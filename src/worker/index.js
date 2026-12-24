// Web Worker 管理器：將耗時的 Lute Md2HTML 移至背景執行緒，主執行緒不卡頓。
// 設計重點：
// 1. 單一共用 Worker：lute.min.js 只下載與初始化一次，避免同頁多個預覽（如清單展開）重複消耗記憶體與初始化時間。
// 2. 以 fetch 取得 lute.min.js 文字後與 Worker 腳本合成 Blob Worker：不解析 JS（主執行緒零負擔）、完整受瀏覽器快取與網路監控追蹤，重建 Worker 時也不必重新發請求。
// 3. 同內容去重（in-flight）＋有界 LRU 快取：例如頁面預覽與目錄（getFaqTocList）同時轉換同一份 Markdown 時只轉一次。
// 4. 取消控制：被取消的任務若尚在佇列會直接移除；若正在執行且有新任務進來，超過閾值仍未結束才終止舊 Worker 重建，兼顧高頻更新（避免反覆重建）與中斷長任務。
// 5. 分級退路：無法建立／執行 Worker（如 CSP）永久停用；fetch 暫時失敗只讓當批退回同步並清掉快取待下次重試（連續失敗達上限才停用）；單筆轉換失敗只讓該筆退回同步。
import {buildWorkerSource} from "./workerSource.js";

const FALLBACK_CODE = "REACT_VDITOR_WORKER_FALLBACK";
const ABORT_CODE = "REACT_VDITOR_WORKER_ABORT";

/** 近期轉換結果的有界快取上限，避免長時間操作累積大量記憶體 */
const MAX_CACHE_ENTRIES = 16;
const MAX_CACHE_CHARS = 2 * 1024 * 1024;
/** fetch 連續失敗達此上限才永久停用 Worker，避免暫時網路閃斷導致整頁無法恢復 */
const MAX_FETCH_FAILURES = 3;
/** 已取消的執行中任務超過此時間仍有新任務等待，才終止 Worker 重建（避免高頻打字預覽反覆重建 Worker） */
const TERMINATE_STALE_MS = 200;

let workerDisabled = false;
let worker = null;
let workerLuteUrl = null;
let booting = false;
let consecutiveFetchFailures = 0;
let nextId = 1;

/** 依 luteUrl 快取已下載並合成好的 Worker Blob URL，重建 Worker 時不必重抓 lute.min.js */
const blobUrlPromises = new Map();
const blobUrls = new Map();

/** 目前正在 Worker 內執行的任務與啟動時間 */
let activeJob = null;
let activeJobStartedAt = 0;
let terminateTimer = null;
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

const clearTerminateTimer = () => {
    if (terminateTimer !== null) {
        clearTimeout(terminateTimer);
        terminateTimer = null;
    }
};

const terminateWorker = () => {
    clearTerminateTimer();
    if (worker) {
        worker.terminate();
        worker = null;
        workerLuteUrl = null;
    }
    activeJob = null;
    activeJobStartedAt = 0;
};

/** 非同步取得合成後的 Blob Worker URL（同一個 luteUrl 只抓一次；失敗由呼叫端移除後可重試） */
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

/** 不可恢復的 Worker 錯誤（如 CSP 擋下或腳本無法執行）：永久停用 Worker 並讓所有等待中的呼叫退回同步 */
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

/**
 * fetch lute.min.js 暫時失敗：清掉失敗的 promise，只讓當批等待該網址的任務退回同步，下次轉換仍會重試 Worker；
 * 連續失敗達 MAX_FETCH_FAILURES 才永久停用。
 */
const handleFetchFailure = (failedUrl, reason) => {
    booting = false;
    blobUrlPromises.delete(failedUrl);
    consecutiveFetchFailures += 1;
    if (consecutiveFetchFailures >= MAX_FETCH_FAILURES) {
        disableWorkerAndFallback(reason);
        return;
    }
    const error = createTaggedError(FALLBACK_CODE, reason);
    for (let i = queue.length - 1; i >= 0; i -= 1) {
        if (queue[i].luteUrl === failedUrl) {
            const [failedJob] = queue.splice(i, 1);
            inFlight.delete(failedJob.key);
            failedJob.subscribers.forEach((sub) => sub.reject(error));
            failedJob.subscribers.clear();
        }
    }
    dispatchNext();
};

/** 已取消的執行中任務若在閾值內無法自行結束，則終止 Worker 讓新任務立刻執行 */
const scheduleStaleTermination = () => {
    if (!activeJob || !activeJob.cancelled || queue.length === 0 || terminateTimer !== null) {
        return;
    }
    const remaining = TERMINATE_STALE_MS - (Date.now() - activeJobStartedAt);
    if (remaining <= 0) {
        terminateWorker();
        dispatchNext();
        return;
    }
    terminateTimer = setTimeout(() => {
        terminateTimer = null;
        if (activeJob && activeJob.cancelled && queue.length > 0) {
            terminateWorker();
            dispatchNext();
        }
    }, remaining);
};

const createWorkerInstance = (luteUrl, url) => {
    const instance = new Worker(url);
    instance.onmessage = (event) => {
        const data = event.data;
        const job = activeJob;
        if (!job || data.id !== job.id) {
            return;
        }
        clearTerminateTimer();
        activeJob = null;
        activeJobStartedAt = 0;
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
            if (data.fatal) {
                disableWorkerAndFallback(error.message);
            } else {
                // 單筆轉換出錯僅讓該筆退回主執行緒，Worker 與佇列中其他任務繼續執行
                dispatchNext();
            }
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
        activeJobStartedAt = Date.now();
        worker.postMessage({
            id: job.id,
            options: job.options,
            markdown: job.markdown,
        });
        return;
    }

    // 放回佇列前端，待非同步取得 Blob URL 並建立 Worker 後執行
    const targetUrl = job.luteUrl;
    queue.unshift(job);
    booting = true;
    getWorkerBlobUrl(targetUrl).then((url) => {
        booting = false;
        consecutiveFetchFailures = 0;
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
            createWorkerInstance(targetUrl, url);
        } catch (error) {
            disableWorkerAndFallback(String(error));
            return;
        }
        dispatchNext();
    }).catch((error) => {
        handleFetchFailure(targetUrl, String(error));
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

    scheduleStaleTermination();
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
            } else if (job === activeJob) {
                scheduleStaleTermination();
            }
        }
    };

    return {promise, cancel};
};
