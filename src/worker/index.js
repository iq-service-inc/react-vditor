// Web Worker 管理器：將耗時的 Lute Md2HTML 移至背景執行緒，主執行緒不卡頓。
// 設計重點：
// 1. 單一共用 Worker：lute.min.js 只下載與初始化一次，避免同頁多個預覽（如清單展開）重複消耗記憶體與初始化時間。
// 2. 以 fetch 取得 lute.min.js 文字後與 Worker 腳本合成 Blob Worker：不解析 JS（主執行緒零負擔）、完整受瀏覽器快取與網路監控追蹤，重建 Worker 時也不必重新發請求。
// 3. 同內容去重（in-flight）＋有界 LRU 快取：例如頁面預覽與目錄（getFaqTocList）同時轉換同一份 Markdown 時只轉一次。
// 4. 取消控制：被取消的任務若尚在佇列會直接移除；若正在執行且有新任務進來，立即終止舊 Worker 並重建，不讓新內容空等舊的長任務。
// 5. 自動退路：無 Worker 環境（Node + jsdom、SSR）或載入失敗（如 CSP 限制）時拋出特定退路錯誤，由呼叫端無縫改用同步轉換。
import {buildWorkerSource} from "./workerSource.js";

const FALLBACK_CODE = "REACT_VDITOR_WORKER_FALLBACK";
const ABORT_CODE = "REACT_VDITOR_WORKER_ABORT";

/** 近期轉換結果的有界快取上限，避免長時間操作累積大量記憶體 */
const MAX_CACHE_ENTRIES = 16;
const MAX_CACHE_CHARS = 2 * 1024 * 1024;

let workerDisabled = false;
let worker = null;
let workerLuteUrl = null;
let booting = false;
let nextId = 1;

/** 依 luteUrl 快取已下載並合成好的 Worker Blob URL，重建 Worker 時不必重抓 lute.min.js */
const blobUrlPromises = new Map();
const blobUrls = new Map();

/** 目前正在 Worker 內執行的任務 */
let activeJob = null;
/** 等待執行的任務佇列 */
const queue = [];
/** 進行中（含排隊中）的任務，以 cacheKey 去重 */
const inFlight = new Map();
/** 最近完成的轉換結果（LRU）：key -> html */
const recentCache = new Map();
let cachedChars = 0;

const createTaggedError = (code, message) => {
    const error = new Error(message);
    error.code = code;
    return error;
};

/** 判斷錯誤是否表示 Worker 不可用、應退回主執行緒同步轉換 */
export const isWorkerFallbackError = (error) => Boolean(error && error.code === FALLBACK_CODE);

/** 判斷錯誤是否為呼叫端主動取消 */
export const isWorkerAbortError = (error) => Boolean(error && error.code === ABORT_CODE);

/** 目前環境是否可使用 Web Worker */
export const canUseWorker = () => !workerDisabled
    && typeof window !== "undefined"
    && typeof fetch === "function"
    && typeof Worker !== "undefined"
    && typeof Blob !== "undefined"
    && typeof URL !== "undefined"
    && typeof URL.createObjectURL === "function";

/** 解析 lute.min.js 的完整網址，作為快取與請求鍵值 */
export const resolveLuteUrl = (cdn) => {
    const relative = `${cdn}/dist/js/lute/lute.min.js`;
    try {
        return new URL(relative, window.location.href).href;
    } catch {
        return relative;
    }
};

const makeCacheKey = (markdown, luteUrl, options) => `${luteUrl}\0${JSON.stringify(options)}\0${markdown}`;

const getFromCache = (key) => {
    if (!recentCache.has(key)) {
        return undefined;
    }
    const html = recentCache.get(key);
    // 更新 LRU 順序
    recentCache.delete(key);
    recentCache.set(key, html);
    return html;
};

const putToCache = (key, html) => {
    if (html.length > MAX_CACHE_CHARS) {
        return;
    }
    if (recentCache.has(key)) {
        cachedChars -= recentCache.get(key).length;
        recentCache.delete(key);
    }
    recentCache.set(key, html);
    cachedChars += html.length;
    while (recentCache.size > MAX_CACHE_ENTRIES || cachedChars > MAX_CACHE_CHARS) {
        const oldestKey = recentCache.keys().next().value;
        cachedChars -= recentCache.get(oldestKey).length;
        recentCache.delete(oldestKey);
    }
};

/** 同步查詢快取，供 VditorPreview 判斷是否可直接顯示、不必閃爍載入中 */
export const getCachedHtml = (markdown, cdn, options) => {
    if (!canUseWorker()) {
        return undefined;
    }
    return getFromCache(makeCacheKey(markdown, resolveLuteUrl(cdn), options));
};

const terminateWorker = () => {
    if (worker) {
        worker.terminate();
        worker = null;
        workerLuteUrl = null;
    }
    activeJob = null;
};

/** 非同步取得合成後的 Blob Worker URL（同一個 luteUrl 只抓一次） */
const getWorkerBlobUrl = (luteUrl) => {
    if (blobUrlPromises.has(luteUrl)) {
        return blobUrlPromises.get(luteUrl);
    }
    const promise = fetch(luteUrl).then((response) => {
        if (!response.ok) {
            throw new Error(`Failed to fetch ${luteUrl}: ${response.status}`);
        }
        return response.text();
    }).then((luteSource) => {
        const url = URL.createObjectURL(new Blob([luteSource, "\n", buildWorkerSource()], {type: "application/javascript"}));
        blobUrls.set(luteUrl, url);
        return url;
    });
    blobUrlPromises.set(luteUrl, promise);
    return promise;
};

/** Worker 發生不可恢復錯誤（如 CSP 擋下或 lute.min.js 載入失敗）：停用 Worker 並讓所有等待中的呼叫退回同步 */
const disableWorkerAndFallback = (reason) => {
    workerDisabled = true;
    booting = false;
    const error = createTaggedError(FALLBACK_CODE, reason);
    const pendingJobs = [];
    if (activeJob) {
        pendingJobs.push(activeJob);
    }
    while (queue.length > 0) {
        pendingJobs.push(queue.shift());
    }
    terminateWorker();
    blobUrls.forEach((url) => URL.revokeObjectURL(url));
    blobUrls.clear();
    blobUrlPromises.clear();
    pendingJobs.forEach((job) => {
        inFlight.delete(job.key);
        job.subscribers.forEach((sub) => sub.reject(error));
        job.subscribers.clear();
    });
};

const createWorkerInstance = (luteUrl, url) => {
    const instance = new Worker(url);
    instance.onmessage = (event) => {
        const data = event.data;
        const job = activeJob;
        if (!job || data.id !== job.id) {
            return;
        }
        activeJob = null;
        inFlight.delete(job.key);
        if (data.ok) {
            putToCache(job.key, data.html);
            job.subscribers.forEach((sub) => sub.resolve(data.html));
            job.subscribers.clear();
            dispatchNext();
        } else {
            const error = createTaggedError(FALLBACK_CODE, data.error || "Worker conversion failed");
            job.subscribers.forEach((sub) => sub.reject(error));
            job.subscribers.clear();
            disableWorkerAndFallback(error.message);
        }
    };
    instance.onerror = (event) => {
        disableWorkerAndFallback(event?.message || "Worker error");
    };
    worker = instance;
    workerLuteUrl = luteUrl;
    return instance;
};

const dispatchNext = () => {
    if (activeJob || booting || queue.length === 0 || workerDisabled) {
        return;
    }
    const job = queue.shift();
    if (job.cancelled) {
        dispatchNext();
        return;
    }
    if (worker && workerLuteUrl !== job.luteUrl) {
        terminateWorker();
    }
    if (worker) {
        activeJob = job;
        worker.postMessage({
            id: job.id,
            options: job.options,
            markdown: job.markdown,
        });
        return;
    }

    // 放回佇列前端，待非同步取得 Blob URL 並建立 Worker 後執行
    queue.unshift(job);
    booting = true;
    getWorkerBlobUrl(job.luteUrl).then((url) => {
        booting = false;
        if (workerDisabled) {
            return;
        }
        // 取等待中的下一個有效任務（原本的 job 可能在等待下載期間被取消）
        while (queue.length > 0 && queue[0].cancelled) {
            queue.shift();
        }
        if (queue.length === 0) {
            return;
        }
        try {
            createWorkerInstance(job.luteUrl, url);
        } catch (error) {
            disableWorkerAndFallback(String(error));
            return;
        }
        dispatchNext();
    }).catch((error) => {
        disableWorkerAndFallback(String(error));
    });
};

/**
 * 在 Web Worker 中執行 Lute Md2HTML。
 * 回傳 `{ promise, cancel }`；cancel() 只取消本次呼叫，若仍有其他呼叫共用同一筆進行中轉換則不中斷。
 */
export const convertInWorker = (markdown, cdn, options) => {
    const text = markdown ?? "";
    if (!canUseWorker()) {
        return {
            promise: Promise.reject(createTaggedError(FALLBACK_CODE, "Web Worker is unavailable")),
            cancel: () => {},
        };
    }

    const luteUrl = resolveLuteUrl(cdn);
    const key = makeCacheKey(text, luteUrl, options);
    const cached = getFromCache(key);
    if (cached !== undefined) {
        return {
            promise: Promise.resolve(cached),
            cancel: () => {},
        };
    }

    let job = inFlight.get(key);
    if (!job) {
        job = {
            id: nextId++,
            key,
            markdown: text,
            luteUrl,
            options,
            cancelled: false,
            subscribers: new Set(),
        };
        inFlight.set(key, job);
        queue.push(job);
    }

    let subscriber;
    const promise = new Promise((resolve, reject) => {
        subscriber = {resolve, reject};
        job.subscribers.add(subscriber);
    });

    // 若目前卡在 Worker 裡的舊任務已經無人訂閱，立刻終止並改跑新的有效任務
    if (activeJob && activeJob.cancelled) {
        terminateWorker();
    }
    dispatchNext();

    const cancel = () => {
        if (!job.subscribers.has(subscriber)) {
            return;
        }
        job.subscribers.delete(subscriber);
        subscriber.reject(createTaggedError(ABORT_CODE, "Conversion cancelled"));
        if (job.subscribers.size === 0) {
            job.cancelled = true;
            inFlight.delete(job.key);
            const queuedIndex = queue.indexOf(job);
            if (queuedIndex >= 0) {
                queue.splice(queuedIndex, 1);
            } else if (job === activeJob && queue.length > 0) {
                // 還有其他排隊中的有效任務，立刻終止已無人等待的舊計算
                terminateWorker();
                dispatchNext();
            }
        }
    };

    return {promise, cancel};
};
