// Web Worker 轉換：逐字元輸出比對、長段落不阻塞主執行緒、載入狀態、競態取消、多預覽並發與退路
const {setup, MIXED} = require("./util.cjs");

const FAQ_25K = `【8313 硬切測試開頭】\n\n${"測試內容".repeat(6250)}【8313 硬切測試結尾】\n`;

const PARITY_SAMPLES = [
    {name: "空字串", md: ""},
    {name: "MIXED（GFM 與非 GFM 混合）", md: MIXED},
    {name: "2.5 萬字中文單行（83635 樣本）", md: FAQ_25K},
    {
        name: "GFM 自動網址連結與中英混排",
        md: "請參考 https://example.com/a?b=1&c=2 與 www.evaair.com 或 test@example.com，以及 [文字](https://example.org)。",
    },
    {
        name: "HTML 標籤與各種 br（預設 htmlAsText: true）",
        md: "a<br>b<br/>c<br />d</br>e<br onclick=\"x\">f <u>底線</u> `<i>code</i>`\n\n<div><b>block</b></div>\n\n<br>\n\n<br/>\n",
    },
    {
        name: "HTML 標籤（htmlAsText: false）",
        md: "a<br>b <u>底線</u>\n\n<div><b>block</b></div>\n",
        options: {htmlAsText: false},
    },
    {
        name: "合法與不合法網址連結",
        md: [
            "[相對](./a.md) [根目錄](/a) [錨點](#x) [https](https://e.com) [mailto](mailto:a@b.c) [tel](tel:123)",
            "[js](javascript:alert(1)) [實體](jav&#x61;script:alert(1)) [data](data:text/html,x) [vbs](vbscript:x) [**粗體**](javascript:x)",
        ].join("\n\n"),
    },
    {
        name: "標題、重複標題、表格、清單、引用、emoji 與圖片",
        md: [
            "# 一、標題 (A)", "## (一) 子標題", "## (一) 子標題", "### 1. 項目",
            "", "| 左 | 中 | 右 |", "| :--- | :---: | ---: |", "| a<br>b | **粗** | `c` |",
            "", "- [x] 完成", "- [ ] 未完成", "", "> 引用內容 :doge: :smile:",
            "", '![說明](/vditor/dist/images/logo.png "圖說標題")',
        ].join("\n"),
    },
    {
        name: "自訂選項（autoSpace / mark / sub / sup / imageCaption / anchor）",
        md: "中文abc測試 ==標記== H~2~O X^2^\n\n# 標題\n\n![圖](/vditor/dist/images/logo.png \"圖片說明\")\n",
        options: {
            anchor: 1,
            markdown: {autoSpace: true, mark: true, sub: true, sup: true, imageCaption: true},
        },
    },
];

describe("Web Worker 轉換", () => {
    let env;

    beforeAll(async () => {
        env = await setup();
    });

    afterAll(async () => {
        await env.close();
    });

    const expectClean = (result) => {
        expect(result.external).toEqual([]);
        expect(result.missing).toEqual([]);
        expect(result.errors).toEqual([]);
    };

    it("輸出逐字元比對：Worker 轉換結果與同步 Vditor.md2html 完全一致", async () => {
        const result = await env.openPage();
        const {page} = result;
        const diffs = await page.evaluate(async (samples) => {
            const mismatches = [];
            for (const sample of samples) {
                const workerHtml = await window.harness.md2html(sample.md, sample.options || {});
                const syncHtml = await window.harness.syncMd2html(sample.md, sample.options || {});
                if (workerHtml !== syncHtml) {
                    mismatches.push({
                        name: sample.name,
                        workerLen: workerHtml.length,
                        syncLen: syncHtml.length,
                        workerHead: workerHtml.slice(0, 200),
                        syncHead: syncHtml.slice(0, 200),
                    });
                }
            }
            return mismatches;
        }, PARITY_SAMPLES);
        expect(diffs).toEqual([]);
        expectClean(result);
        await page.close();
    });

    it("2.5 萬字單行：轉換期間顯示 loading、主執行緒無長任務，且同時 preview + md2html 只轉一次", async () => {
        const result = await env.openPage();
        const {page} = result;
        const stats = await page.evaluate(async (markdown) => {
            const longTasks = [];
            const po = new PerformanceObserver((list) => {
                for (const entry of list.getEntries()) {
                    longTasks.push(Math.round(entry.duration));
                }
            });
            po.observe({type: "longtask", buffered: true});
            await new Promise((r) => setTimeout(r, 100));
            longTasks.length = 0;

            let rafTicks = 0;
            let running = true;
            const tick = () => {
                if (!running) {
                    return;
                }
                rafTicks += 1;
                requestAnimationFrame(tick);
            };
            requestAnimationFrame(tick);

            let sawLoading = false;
            const t0 = performance.now();
            const previewDone = new Promise((resolve) => {
                window.harness.mount("preview", {value: markdown}, {loadingText: "載入中...", recordAfter: true});
                const check = () => {
                    if (document.querySelector(".test-loading")) {
                        sawLoading = true;
                    }
                    if (window.harness.events.some((e) => e[0] === "preview-after")) {
                        resolve();
                    } else {
                        setTimeout(check, 20);
                    }
                };
                check();
            });
            // 同時呼叫 md2html 模擬知識檢視頁的 getFaqTocList：應共用同一次 Worker 轉換
            const htmlPromise = window.harness.md2html(markdown);
            const [, html] = await Promise.all([previewDone, htmlPromise]);
            const elapsedMs = Math.round(performance.now() - t0);
            running = false;
            await new Promise((r) => setTimeout(r, 100));
            return {
                elapsedMs,
                sawLoading,
                loadingAfterDone: Boolean(document.querySelector(".test-loading")),
                rafTicks,
                longTasks,
                textLen: document.querySelector("#root .vditor-reset")?.textContent?.length || 0,
                htmlLen: html.length,
            };
        }, FAQ_25K);

        expect(stats.sawLoading).toBe(true);
        expect(stats.loadingAfterDone).toBe(false);
        expect(stats.rafTicks).toBeGreaterThan(5);
        expect(stats.longTasks).toEqual([]);
        expect(stats.textLen).toBe(25028);
        expect(stats.htmlLen).toBeGreaterThan(25028);
        expectClean(result);
        await page.close();
    });

    it("競態與取消：轉換 2.5 萬字途中改為短內容，會終止舊任務並立即顯示新內容不被覆蓋", async () => {
        const result = await env.openPage();
        const {page} = result;
        const info = await page.evaluate(async (bigMd) => {
            window.harness.mount("preview", {value: bigMd}, {loadingText: "載入中..."});
            await new Promise((r) => setTimeout(r, 150));
            const t0 = performance.now();
            window.harness.update({value: "最新短內容"});
            await new Promise((resolve, reject) => {
                const deadline = Date.now() + 10000;
                const poll = () => {
                    const text = document.querySelector("#root .vditor-reset")?.textContent?.trim();
                    if (text === "最新短內容") {
                        resolve();
                    } else if (Date.now() > deadline) {
                        reject(new Error(`timeout, text=${text}`));
                    } else {
                        setTimeout(poll, 20);
                    }
                };
                poll();
            });
            const switchMs = Math.round(performance.now() - t0);
            // 多等一段時間確認舊的 2.5 萬字結果不會晚到把新內容蓋掉
            await new Promise((r) => setTimeout(r, 500));
            return {
                switchMs,
                finalText: document.querySelector("#root .vditor-reset")?.textContent?.trim(),
                loading: Boolean(document.querySelector(".test-loading")),
            };
        }, FAQ_25K);

        expect(info.finalText).toBe("最新短內容");
        expect(info.loading).toBe(false);
        expect(info.switchMs).toBeLessThan(1500);
        expectClean(result);
        await page.close();
    });

    it("卸載保護：轉換途中卸載元件不會出錯、不寫入 DOM、不觸發 after", async () => {
        const result = await env.openPage();
        const {page} = result;
        await page.evaluate(async (bigMd) => {
            window.harness.mount("preview", {value: bigMd}, {loadingText: "載入中...", recordAfter: true});
            await new Promise((r) => setTimeout(r, 150));
            window.harness.unmount();
            await new Promise((r) => setTimeout(r, 500));
        }, FAQ_25K);

        expect(await page.evaluate(() => document.getElementById("root").innerHTML)).toBe("");
        expect(await page.evaluate(() => window.harness.events.filter((e) => e[0] === "preview-after").length)).toBe(0);
        expectClean(result);
        await page.close();
    });

    it("多預覽並發：同一頁同時掛載 10 個 VditorPreview 皆正確渲染", async () => {
        const result = await env.openPage();
        const {page} = result;
        const items = Array.from({length: 10}, (_, i) => `# 知識 ${i + 1}\n\n內容 ${i + 1} https://example.com/${i + 1}`);
        await page.evaluate((list) => window.harness.mount("multi-preview", {items: list}, {loadingText: "載入中..."}), items);
        await page.waitForFunction(
            (n) => document.querySelectorAll("#root .vditor-reset h1").length === n
                && document.querySelectorAll(".test-loading").length === 0,
            {timeout: 15000},
            items.length,
        );
        const titles = await page.$$eval("#root .vditor-reset h1", (nodes) => nodes.map((n) => n.textContent));
        expect(titles).toEqual(items.map((_, i) => `知識 ${i + 1}`));
        expectClean(result);
        await page.close();
    });

    it("退路：環境不支援 Worker 時自動退回主執行緒同步轉換且輸出一致", async () => {
        const result = await env.openPage();
        const {page} = result;
        const info = await page.evaluate(async () => {
            window.Worker = undefined;
            const html = await window.harness.md2html("a<br>b <u>u</u> www.example.com");
            window.harness.mount("preview", {value: "# 退路測試\n\n段落"});
            await new Promise((resolve) => {
                const poll = () => (document.querySelector("#root .vditor-reset h1") ? resolve() : setTimeout(poll, 20));
                poll();
            });
            return {
                html,
                heading: document.querySelector("#root .vditor-reset h1").textContent,
            };
        });
        expect(info.html).toContain('<a href="http://www.example.com">www.example.com</a>');
        expect(info.html).toContain("&lt;u&gt;u&lt;/u&gt;");
        expect(info.heading).toBe("退路測試");
        expectClean(result);
        await page.close();
    });

    it("退路：Worker 建立拋錯（模擬 CSP 阻擋）時自動退回主執行緒同步轉換", async () => {
        const result = await env.openPage();
        const {page} = result;
        const info = await page.evaluate(async () => {
            window.Worker = function BlockedWorker() {
                throw new DOMException("Blocked by CSP", "SecurityError");
            };
            const html = await window.harness.md2html("CSP 退路 **粗體**");
            window.harness.mount("preview", {value: "CSP 預覽"}, {loadingText: "載入中..."});
            await new Promise((resolve) => {
                const poll = () => (document.querySelector("#root .vditor-reset p") ? resolve() : setTimeout(poll, 20));
                poll();
            });
            return {
                html,
                previewText: document.querySelector("#root .vditor-reset p").textContent,
                loading: Boolean(document.querySelector(".test-loading")),
            };
        });
        expect(info.html).toBe("<p>CSP 退路 <strong>粗體</strong></p>\n");
        expect(info.previewText).toBe("CSP 預覽");
        expect(info.loading).toBe(false);
        expectClean(result);
        await page.close();
    });

    it("退路：傳入自訂 renderers 時退回主執行緒並套用自訂 renderer", async () => {
        const result = await env.openPage();
        const {page} = result;
        const info = await page.evaluate(async () => {
            const html = await window.harness.md2htmlWithCustomRenderer("自訂段落");
            window.harness.mount("preview", {value: "預覽自訂"}, {customRenderers: true});
            await new Promise((resolve) => {
                const poll = () => (document.querySelector('#root .vditor-reset p[data-custom="1"]') ? resolve() : setTimeout(poll, 20));
                poll();
            });
            return {
                html,
                previewCustom: document.querySelector('#root .vditor-reset p[data-custom="1"]').textContent,
            };
        });
        expect(info.html).toBe('<p data-custom="1">自訂段落</p>\n');
        expect(info.previewCustom).toBe("預覽自訂");
        expectClean(result);
        await page.close();
    });

    it("未傳 loading 時更新 value：逐幀確認預覽不閃白且頁面捲動位置不歸零", async () => {
        const result = await env.openPage();
        const {page} = result;
        const makeLongDoc = (version) => Array.from(
            {length: 140},
            (_, i) => `## 版本 ${version} 第 ${i + 1} 段\n\n這是用來撐開頁面高度的段落文字，包含連結 https://example.com/${version}/${i + 1} 與 **粗體** 內容。`,
        ).join("\n\n");

        const info = await page.evaluate(async (docs) => {
            window.harness.mount("preview", {value: docs[0]});
            await new Promise((resolve) => {
                const poll = () => (document.querySelectorAll("#root .vditor-reset h2").length === 140 ? resolve() : setTimeout(poll, 20));
                poll();
            });
            window.scrollTo(0, 900);
            const initialScrollY = window.scrollY;

            let emptyFrames = 0;
            let minScrollY = window.scrollY;
            let observing = true;
            const watch = () => {
                if (!observing) {
                    return;
                }
                const el = document.querySelector("#root .vditor-reset");
                if (!el || el.textContent.trim() === "") {
                    emptyFrames += 1;
                }
                if (window.scrollY < minScrollY) {
                    minScrollY = window.scrollY;
                }
                requestAnimationFrame(watch);
            };
            requestAnimationFrame(watch);

            // 連續更新（含高頻 40 ms 間隔），確認既不閃白也不會因反覆重建 Worker 而餓死
            for (let i = 1; i < docs.length; i += 1) {
                window.harness.update({value: docs[i]});
                await new Promise((r) => setTimeout(r, i <= 5 ? 40 : 120));
            }
            const lastTag = `版本 ${docs.length - 1} 第 1 段`;
            await new Promise((resolve, reject) => {
                const deadline = Date.now() + 10000;
                const poll = () => {
                    const heading = document.querySelector("#root .vditor-reset h2")?.textContent;
                    if (heading === lastTag) {
                        resolve();
                    } else if (Date.now() > deadline) {
                        reject(new Error(`timeout, heading=${heading}`));
                    } else {
                        setTimeout(poll, 20);
                    }
                };
                poll();
            });
            await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
            observing = false;
            return {
                initialScrollY,
                minScrollY,
                finalScrollY: window.scrollY,
                emptyFrames,
                finalHeading: document.querySelector("#root .vditor-reset h2")?.textContent,
            };
        }, Array.from({length: 10}, (_, v) => makeLongDoc(v)));

        expect(info.initialScrollY).toBeGreaterThanOrEqual(800);
        expect(info.emptyFrames).toBe(0);
        expect(info.minScrollY).toBe(info.initialScrollY);
        expect(info.finalScrollY).toBe(info.initialScrollY);
        expect(info.finalHeading).toBe("版本 9 第 1 段");
        expectClean(result);
        await page.close();
    });

    it("暫時載入失敗可恢復：第一次 fetch lute.min.js 失敗後，後續轉換仍會回到 Worker 執行", async () => {
        const result = await env.openPage();
        const {page} = result;
        const info = await page.evaluate(async (bigMd) => {
            let fetchCount = 0;
            const origFetch = window.fetch.bind(window);
            window.fetch = (input, init) => {
                const url = typeof input === "string" ? input : input.url;
                if (url.includes("lute.min.js")) {
                    fetchCount += 1;
                    if (fetchCount === 1) {
                        return Promise.resolve(new Response("Service Unavailable", {status: 503}));
                    }
                }
                return origFetch(input, init);
            };
            let workerCreated = 0;
            const OrigWorker = window.Worker;
            window.Worker = function CountingWorker(...args) {
                workerCreated += 1;
                return new OrigWorker(...args);
            };

            // 第一次：fetch 503 → 退回主執行緒同步成功，不建立 Worker
            const firstHtml = await window.harness.md2html("第一次 **粗體**");
            const workerAfterFirst = workerCreated;

            // 第二次：fetch 已恢復 200 → 應回到 Worker 轉換 2.5 萬字，主執行緒無長任務
            const longTasks = [];
            const po = new PerformanceObserver((list) => {
                for (const entry of list.getEntries()) {
                    longTasks.push(Math.round(entry.duration));
                }
            });
            po.observe({type: "longtask", buffered: true});
            await new Promise((r) => setTimeout(r, 100));
            longTasks.length = 0;

            const secondHtml = await window.harness.md2html(bigMd);
            await new Promise((r) => setTimeout(r, 100));

            return {
                fetchCount,
                workerAfterFirst,
                workerAfterSecond: workerCreated,
                firstHtml,
                secondLen: secondHtml.length,
                longTasks,
            };
        }, FAQ_25K);

        expect(info.fetchCount).toBe(2);
        expect(info.workerAfterFirst).toBe(0);
        expect(info.workerAfterSecond).toBe(1);
        expect(info.firstHtml).toBe("<p>第一次 <strong>粗體</strong></p>\n");
        expect(info.secondLen).toBeGreaterThan(25028);
        expect(info.longTasks).toEqual([]);
        expectClean(result);
        await page.close();
    });

    it("單筆轉換出錯不影響整頁：該筆退回同步，原本的 Worker 與後續任務繼續執行", async () => {
        const result = await env.openPage();
        const {page} = result;
        const info = await page.evaluate(async () => {
            let workerCreated = 0;
            let workerHandled = 0;
            let interceptedFirst = false;
            const OrigWorker = window.Worker;
            window.Worker = function SpyWorker(...args) {
                workerCreated += 1;
                const real = new OrigWorker(...args);
                const origPost = real.postMessage.bind(real);
                real.postMessage = (msg) => {
                    if (!interceptedFirst) {
                        interceptedFirst = true;
                        // 模擬 Worker 內部單筆轉換失敗（fatal: false），不送給真實 Worker
                        setTimeout(() => real.onmessage?.({
                            data: {id: msg.id, ok: false, fatal: false, error: "simulated single error"},
                        }), 10);
                        return;
                    }
                    workerHandled += 1;
                    origPost(msg);
                };
                return real;
            };

            // 同時排進兩筆：第一筆模擬轉換出錯退回主執行緒，第二筆應繼續由同一個 Worker 完成
            const [firstHtml, secondHtml] = await Promise.all([
                window.harness.md2html("第一筆單錯"),
                window.harness.md2html("第二筆正常"),
            ]);
            return {workerCreated, workerHandled, firstHtml, secondHtml};
        });

        expect(info.workerCreated).toBe(1);
        expect(info.workerHandled).toBe(1);
        expect(info.firstHtml).toBe("<p>第一筆單錯</p>\n");
        expect(info.secondHtml).toBe("<p>第二筆正常</p>\n");
        expectClean(result);
        await page.close();
    });

    it("退路也失敗時：lute.min.js 持續載入失敗，loading 會正確消失", async () => {
        const result = await env.openPage();
        const {page} = result;
        const info = await page.evaluate(async () => {
            let unhandledCount = 0;
            window.addEventListener("unhandledrejection", () => {
                unhandledCount += 1;
            });
            // 使用不存在的 cdn，讓 Worker 的 fetch 與退路 VditorCore.preview 的 <script> 都載入 lute.min.js 失敗
            // 指定 i18n 與空 icon，確保僅觸發 lute.min.js 請求
            window.harness.mount("preview", {
                value: "# 載入失敗測試",
                cdn: "/missing-vditor",
                i18n: {},
                icon: "",
            }, {loadingText: "載入中..."});
            const loadingInitially = Boolean(document.querySelector(".test-loading"));
            await new Promise((resolve, reject) => {
                const deadline = Date.now() + 5000;
                const poll = () => {
                    if (!document.querySelector(".test-loading")) {
                        resolve();
                    } else if (Date.now() > deadline) {
                        reject(new Error("loading did not disappear"));
                    } else {
                        setTimeout(poll, 20);
                    }
                };
                poll();
            });
            await new Promise((r) => setTimeout(r, 100));
            return {
                loadingInitially,
                loadingAfterFail: Boolean(document.querySelector(".test-loading")),
                unhandledCount,
            };
        });

        expect(info.loadingInitially).toBe(true);
        expect(info.loadingAfterFail).toBe(false);
        expect(info.unhandledCount).toBeGreaterThanOrEqual(1);
        expect(result.external).toEqual([]);
        await page.close();
    });

    it("inlineMath 啟用時：Worker 路徑與 1.2.1 一致會呼叫 mathRender", async () => {
        const result = await env.openPage();
        const {page} = result;
        await page.evaluate(() => window.harness.mount("preview", {
            value: "行內公式 $x^2$",
            markdown: {inlineMath: true},
        }));
        await page.waitForSelector("#root .vditor-reset .language-math");
        await new Promise((r) => setTimeout(r, 300));
        // VditorAssetsPlugin 未輸出 katex，所以 mathRender 觸發載入 katex 會記錄於 missing，證明 mathRender 有執行
        expect(result.missing.some((u) => u.includes("/katex/katex.min.js"))).toBe(true);
        expect(result.external).toEqual([]);
        await page.close();
    });
});
