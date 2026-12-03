// br 以外的 HTML 標籤在編輯區與預覽顯示成文字，值不變；br 維持 vditor 原本的行為
const {setup, waitReady} = require("./util.cjs");

describe("HTML 標籤當成文字（br 除外）", () => {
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

    const mountEditor = async (props) => {
        const result = await env.openPage();
        await result.page.evaluate((p) => window.harness.mount("editor", p), props);
        await waitReady(result.page);
        return result;
    };

    const EDITOR = "#root .vditor-wysiwyg .vditor-reset";

    /** 編輯區裡 vditor 的 inline HTML 標記（去掉零寬空白） */
    const htmlInlines = (page) => page.$$eval(`${EDITOR} [data-type=html-inline]`,
        (nodes) => nodes.map((node) => node.textContent.replace(/​/g, "")));

    const getValue = (page) => page.evaluate(() => window.harness.ref().getValue());

    /** 掛上編輯器，回傳編輯區 DOM 與 getValue() */
    const loaded = async (value, htmlAsText) => {
        const result = await mountEditor({value, htmlAsText});
        const info = await result.page.evaluate((selector) => ({
            dom: document.querySelector(selector).innerHTML,
            value: window.harness.ref().getValue(),
        }), EDITOR);
        expectClean(result);
        await result.page.close();
        return info;
    };

    it("wysiwyg 載入：HTML 標籤與 HTML 區塊顯示成文字，值跟 htmlAsText 為 false 時相同", async () => {
        const markdown = "a<u>u</u> <kbd>K</kbd>\n\n<div><b>block</b></div>\n\n<img alt=\"pic\">\n\n| a |\n| - |\n| 1<i>2</i> |\n";
        const result = await mountEditor({value: markdown});
        const {page} = result;
        expect(await htmlInlines(page)).toEqual([]);
        expect(await page.$$eval(`${EDITOR} :is(u, kbd, b, i, img, [data-type=html-block])`, (nodes) => nodes.length)).toBe(0);
        expect(await page.$eval(EDITOR, (node) => node.textContent)).toContain("<div><b>block</b></div>");
        const value = await getValue(page);
        expectClean(result);
        await page.close();
        expect(value).toBe((await loaded(markdown, false)).value);
    });

    it("wysiwyg 載入只含 br 的內容：編輯區與值都跟 htmlAsText 為 false 時相同", async () => {
        const markdown = "a<br/>b</br>c<BR>d\n\n<br>\n\n| a |\n| - |\n| 1<br>2 |\n";
        expect(await loaded(markdown, true)).toEqual(await loaded(markdown, false));
    });

    it("wysiwyg 打字：標籤立即顯示成文字，游標位置不變，值不跳脫", async () => {
        const result = await mountEditor({value: "ab"});
        const {page} = result;
        // 游標放在 a 與 b 之間
        await page.evaluate((selector) => {
            const editor = document.querySelector(selector);
            editor.focus();
            const range = document.createRange();
            range.setStart(editor.querySelector("p").firstChild, 1);
            getSelection().removeAllRanges();
            getSelection().addRange(range);
        }, EDITOR);
        await page.keyboard.type("<u>x</u><br>");
        await page.waitForFunction(() => window.harness.events.some((e) => e[0] === "input" && e[1].includes("<br>")));

        expect(await htmlInlines(page)).toEqual(["<br>"]);
        const value = await getValue(page);
        expect(value).toBe("a<u>x</u><br>b\n");
        expect(await page.evaluate(() => window.harness.events.filter((e) => e[0] === "input").pop()[1])).toBe(value);
        expectClean(result);
        await page.close();
    });

    it("wysiwyg 貼上含 HTML 的內容：顯示成文字，值不跳脫", async () => {
        const result = await mountEditor({value: "start"});
        const {page} = result;
        await page.evaluate(() => window.harness.ref().focus());
        await page.keyboard.press("End");
        await page.evaluate(() => {
            const data = new DataTransfer();
            data.setData("text/plain", "x y");
            data.setData("text/html", "<span>x</span> <u>y</u>");
            const target = getSelection().getRangeAt(0).startContainer;
            (target.nodeType === 1 ? target : target.parentElement).dispatchEvent(
                new ClipboardEvent("paste", {clipboardData: data, bubbles: true, cancelable: true}));
        });
        await page.waitForFunction(() => window.harness.events.some((e) => e[0] === "input"));

        expect(await htmlInlines(page)).toEqual([]);
        expect(await page.$eval(EDITOR, (node) => node.textContent)).toContain("<u>y</u>");
        expect(await getValue(page)).toBe("startx <u>y</u>\n");
        expectClean(result);
        await page.close();
    });

    it("sv 分割預覽：HTML 標籤顯示成文字，br 照常換行；htmlAsText 為 false 時照常渲染", async () => {
        const preview = async (htmlAsText) => {
            const result = await mountEditor({mode: "sv", value: "a<br>b <u>c</u>\n", htmlAsText});
            await result.page.waitForFunction(() => document.querySelector("#root .vditor-preview .vditor-reset p"));
            const info = await result.page.$eval("#root .vditor-preview .vditor-reset p", (p) => ({
                text: p.textContent, br: p.querySelectorAll("br").length, u: p.querySelectorAll("u").length,
            }));
            expectClean(result);
            await result.page.close();
            return info;
        };
        expect(await preview(true)).toEqual({text: "ab <u>c</u>", br: 1, u: 0});
        expect(await preview(false)).toEqual({text: "ab c", br: 1, u: 1});
    });

    it("VditorPreview 與 md2html 的 htmlAsText 為 false：HTML 照常渲染", async () => {
        const result = await env.openPage();
        const {page} = result;
        await page.evaluate(() => window.harness.mount("preview", {value: "a<u>b</u>\n", htmlAsText: false}));
        await page.waitForSelector("#root .vditor-reset p");
        expect(await page.evaluate(() => document.querySelectorAll("#root .vditor-reset p u").length)).toBe(1);
        expect(await page.evaluate(() => window.harness.md2html("a<u>b</u>\n", {htmlAsText: false}))).toContain("<p>a<u>b</u></p>");
        expectClean(result);
        await page.close();
    });

    it("VditorPreview 與 md2html：HTML 標籤原樣顯示成文字，br 與硬換行照常換行", async () => {
        const result = await env.openPage();
        const {page} = result;
        const markdown = "a<br>b `<i>` <u>u</u>\n\n|x|\n|-|\n|1<br>2|\n\n<div>d</div>\n\n<br>\n\n硬  \n換行\n";
        await page.evaluate((md) => window.harness.mount("preview", {value: md}), markdown);
        await page.waitForSelector("#root table");
        const info = await page.evaluate(() => {
            const root = document.querySelector("#root .vditor-reset");
            return {
                text: root.querySelector("p").textContent,
                cell: root.querySelector("td").textContent,
                div: root.querySelector("div div") === null && root.textContent.includes("<div>d</div>"),
                breaks: root.querySelectorAll("br").length,
            };
        });
        expect(info).toEqual({text: "ab <i> <u>u</u>", cell: "12", div: true, breaks: 4});

        const html = await page.evaluate((md) => window.harness.md2html(md), markdown);
        expect(html).toContain("<p>a<br>b <code>&lt;i&gt;</code> &lt;u&gt;u&lt;/u&gt;</p>");
        expect(html).toContain("<td>1<br>2</td>");
        expect(html).toContain("<p>&lt;div&gt;d&lt;/div&gt;");
        expect(html).toContain("<br>\n<p>硬<br />");
        expectClean(result);
        await page.close();
    });
});
