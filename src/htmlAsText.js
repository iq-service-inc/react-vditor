// br 以外的 HTML 標籤在編輯區與預覽一律顯示成文字，Markdown 的值不變：
// - 由 Lute 判斷哪些是 HTML，依節點類型改寫輸出（JS renderer）
// - 編輯區輸出普通文字，vditor 轉回 Markdown 時原樣輸出標籤，所以值不變
// - br 維持 vditor 原本的行為；renderer 無法退回 Lute 的預設輸出，所以照 Lute 的寫法自己輸出
/* global Lute */

// ── 判斷 br ──

/** 不帶屬性的 br（<br>、<br/>、<br />、</br>）；帶屬性的仍當成文字，以免 onclick 等屬性被渲染 */
export const BR_TAG = String.raw`<\/?br\s*\/?>`;
const BR_PATTERN = new RegExp(String.raw`^${BR_TAG}$`, "i");
const BR_BLOCK_PATTERN = new RegExp(String.raw`^(?:${BR_TAG}\s*)+$`, "i");

const isBr = (html) => BR_PATTERN.test(html);
/** 只由 br 組成的 HTML 區塊，例如單獨一行的 <br>；html 要先 trim */
const isBrBlock = (html) => BR_BLOCK_PATTERN.test(html);

/** 只在進入節點時輸出 */
const onEnter = (render) => (node, entering) => [entering ? render(node.TokensStr(), node) : "", Lute.WalkContinue];

// ── 預覽（Md2HTML）──

/** br 照常輸出，其他 HTML 標籤顯示成文字 */
export const htmlAsTextRenderers = () => ({
    renderInlineHTML: onEnter((html) => (isBr(html) ? html : Lute.EscapeHTMLStr(html))),
    renderHTMLBlock: onEnter((html) => {
        const trimmed = html.trim();
        return isBrBlock(trimmed) ? `${trimmed}\n` : `<p>${Lute.EscapeHTMLStr(html)}</p>`;
    }),
});

// ── 編輯器（wysiwyg DOM）──

const ZWSP = "\u200b";

/** vditor 在 wysiwyg DOM 中標記游標的元素，交給 Lute 前換成 Lute.Caret */
const FRONT_END_CARET = "<wbr>";

/** Lute 的 ast.NodeTableCell */
const NODE_TABLE_CELL = 109;

/** 同 Lute render/vditor_wysiwyg_renderer.go 的 renderInlineHTML 對 br 的輸出 */
const brInline = (html, node) => {
    if (html === "<br />" && node.ParentIs(NODE_TABLE_CELL)) {
        return html;
    }
    // 前面沒有文字時補一個零寬空白，游標才能停在 inline HTML 前面
    const needsLeadingZwsp = ["", ZWSP].includes(node.PreviousNodeText().replaceAll(Lute.Caret, ""));
    const code = `<code data-type="html-inline">${ZWSP}${Lute.EscapeHTMLStr(html.replaceAll(ZWSP, ""))}</code>`;
    return needsLeadingZwsp ? ZWSP + code : code;
};

/** 同上檔案的 renderHTML；html 要先 trim */
const brBlock = (html) => '<div class="vditor-wysiwyg__block" data-type="html-block" data-block="0">'
    + `<pre><code>${Lute.EscapeHTMLStr(html)}</code></pre>`
    + `<pre class="vditor-wysiwyg__preview" data-render="2">${html.replaceAll(Lute.Caret, "")}</pre></div>`;

/** 在編輯器的 lute 設定 renderer：載入、貼上、打字、預覽時，br 以外的 HTML 標籤都顯示成文字 */
export const applyHtmlAsText = (lute) => {
    /** 這次轉換有沒有把標籤輸出成文字；renderer 共用，每次轉換前重設 */
    let asText = false;
    const toVditorDOM = {
        renderInlineHTML: onEnter((html, node) => {
            if (isBr(html)) {
                return brInline(html, node);
            }
            asText = true;
            return Lute.EscapeHTMLStr(html);
        }),
        renderHTMLBlock: onEnter((html) => {
            const trimmed = html.trim();
            if (isBrBlock(trimmed)) {
                return brBlock(trimmed);
            }
            asText = true;
            return `<p data-block="0">${Lute.EscapeHTMLStr(html)}</p>`;
        }),
    };
    lute.SetJSRenderers({
        renderers: {
            Md2VditorDOM: toVditorDOM,
            HTML2VditorDOM: toVditorDOM,   // 貼上 HTML 時使用
            Md2HTML: htmlAsTextRenderers(),
        },
    });
    // 打字時 vditor 用 SpinVditorDOM 重新產生區塊，它不套用 JS renderer：
    // 結果含 HTML 時改經 Md2VditorDOM 重新產生，游標以 Lute.Caret 保留
    const spin = lute.SpinVditorDOM.bind(lute);
    lute.SpinVditorDOM = (html) => {
        const output = spin(html);
        if (!/data-type="html-(?:inline|block)"/.test(output)) {
            return output;
        }
        asText = false;
        const dom = lute.Md2VditorDOM(lute.VditorDOM2Md(output.replaceAll(FRONT_END_CARET, Lute.Caret)));
        return asText ? dom.replaceAll(Lute.Caret, FRONT_END_CARET) : output;
    };
};
