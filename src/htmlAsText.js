// br 以外的 HTML 標籤在預覽一律顯示成文字：
// - 由 Lute 判斷哪些是 HTML，依節點類型改寫輸出（JS renderer）
// - br 維持 vditor 原本的行為
/* global Lute */

// ── 判斷 br ──

/** 不帶屬性的 br（<br>、<br/>、<br />、</br>）；帶屬性的仍當成文字，以免 onclick 等屬性被渲染 */
const BR_TAG = String.raw`<\/?br\s*\/?>`;
const BR_PATTERN = new RegExp(String.raw`^${BR_TAG}$`, "i");
const BR_BLOCK_PATTERN = new RegExp(String.raw`^(?:${BR_TAG}\s*)+$`, "i");

const isBr = (html) => BR_PATTERN.test(html);
/** 只由 br 組成的 HTML 區塊，例如單獨一行的 <br>；html 要先 trim */
const isBrBlock = (html) => BR_BLOCK_PATTERN.test(html);

/** 只在進入節點時輸出 */
const onEnter = (render) => (node, entering) => [entering ? render(node.TokensStr()) : "", Lute.WalkContinue];

// ── 預覽（Md2HTML）──

/** br 照常輸出，其他 HTML 標籤顯示成文字 */
export const htmlAsTextRenderers = () => ({
    renderInlineHTML: onEnter((html) => (isBr(html) ? html : Lute.EscapeHTMLStr(html))),
    renderHTMLBlock: onEnter((html) => {
        const trimmed = html.trim();
        return isBrBlock(trimmed) ? `${trimmed}\n` : `<p>${Lute.EscapeHTMLStr(html)}</p>`;
    }),
});
