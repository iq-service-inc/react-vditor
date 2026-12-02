// br 以外的 HTML 標籤在預覽顯示成文字；br 維持 vditor 原本的行為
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
