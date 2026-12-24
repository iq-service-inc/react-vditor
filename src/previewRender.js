// 與 vditor 4.0.1 的 previewRender.ts（md2html / previewRender）逐項對齊的主執行緒後處理：
// - Worker 僅負責耗時的 Lute Md2HTML（純字串運算）
// - 本模組負責載入語系／圖示腳本、imageCaption、DOM 寫入、程式碼複製按鈕與上色（codeRender / highlightRender）等需要 DOM 的步驟
import VditorCore from "vditor";

const SUPPORTED_LANGS = [
    "de_DE", "en_US", "es_ES", "fr_FR", "ja_JP", "ko_KR",
    "pt_BR", "ru_RU", "sv_SE", "vi_VN", "zh_CN", "zh_TW",
];

/** 與 vditor 4.0.1 util/addScript.ts 相同：以相同 id 避免與編輯器重複載入腳本 */
const addScript = (src, id) => new Promise((resolve, reject) => {
    if (document.getElementById(id)) {
        resolve(true);
        return;
    }
    const script = document.createElement("script");
    script.src = src;
    script.async = true;
    document.head.appendChild(script);
    script.onerror = (event) => reject(event);
    script.onload = () => {
        if (document.getElementById(id)) {
            script.remove();
            resolve(true);
            return;
        }
        script.id = id;
        resolve(true);
    };
});

/** 預先載入 Vditor 預覽後處理需要的語系與圖示腳本（可與 Worker 轉換平行進行） */
export const ensurePreviewScripts = async (merged) => {
    if (!merged.i18n) {
        if (!SUPPORTED_LANGS.includes(merged.lang)) {
            throw new Error("options.lang error, see https://ld246.com/article/1549638745630#options");
        }
        const i18nPrefix = "vditorI18nScript";
        const i18nId = i18nPrefix + merged.lang;
        document.querySelectorAll(`head script[id^="${i18nPrefix}"]`).forEach((el) => {
            if (el.id !== i18nId) {
                document.head.removeChild(el);
            }
        });
        await addScript(`${merged.cdn}/dist/js/i18n/${merged.lang}.js`, i18nId);
    } else {
        window.VditorI18n = merged.i18n;
    }
    if (merged.icon) {
        await addScript(`${merged.cdn}/dist/js/icons/${merged.icon}.js`, "vditorIconScript");
    }
};

/** 與 vditor 4.0.1 markdown/imageCaptionRender.ts 的 renderImageCaptionHTML 一致 */
const getContentNodes = (element) => Array.from(element.childNodes).filter((node) => {
    if (node.nodeType === Node.COMMENT_NODE) {
        return false;
    }
    if (node.nodeType === Node.TEXT_NODE) {
        return node.textContent.replace(/\u200b/g, "").trim() !== "";
    }
    if (!(node instanceof HTMLElement)) {
        return true;
    }
    return node.tagName !== "WBR";
});

const getStandaloneImage = (paragraph) => {
    const nodes = getContentNodes(paragraph);
    if (nodes.length !== 1 || !(nodes[0] instanceof HTMLElement)) {
        return undefined;
    }
    const container = nodes[0];
    if (container instanceof HTMLImageElement) {
        return {container, image: container};
    }
    if (container instanceof HTMLAnchorElement) {
        const linkNodes = getContentNodes(container);
        if (linkNodes.length === 1 && linkNodes[0] instanceof HTMLImageElement) {
            return {container, image: linkNodes[0]};
        }
    }
    return undefined;
};

export const renderImageCaptionHTML = (html, enable) => {
    if (!enable) {
        return html;
    }
    const container = document.createElement("div");
    container.innerHTML = html;
    container.querySelectorAll("p").forEach((paragraph) => {
        const imageData = getStandaloneImage(paragraph);
        const caption = imageData?.image.getAttribute("title")?.trim();
        if (!imageData || !caption) {
            return;
        }
        const figure = document.createElement("figure");
        Array.from(paragraph.attributes).forEach((attribute) => {
            figure.setAttribute(attribute.name, attribute.value);
        });
        figure.classList.add("vditor-image");
        const figcaption = document.createElement("figcaption");
        figcaption.textContent = caption;
        figure.append(imageData.container, figcaption);
        paragraph.replaceWith(figure);
    });
    return container.innerHTML;
};

/** 與 vditor 4.0.1 markdown/anchorRender.ts 一致 */
const anchorRender = (type) => {
    document.querySelectorAll(".vditor-anchor").forEach((anchor) => {
        if (type === 1) {
            anchor.classList.add("vditor-anchor--left");
        }
        anchor.onclick = () => {
            const id = anchor.getAttribute("href").substr(1);
            const target = document.getElementById("vditorAnchor-" + id);
            if (target) {
                document.querySelector("html").scrollTop = target.offsetTop;
            }
        };
    });
    window.onhashchange = () => {
        const element = document.getElementById("vditorAnchor-" + decodeURIComponent(window.location.hash.substr(1)));
        if (element) {
            document.querySelector("html").scrollTop = element.offsetTop;
        }
    };
};

/**
 * 將轉換並通過 transform 的 HTML 掛載進 previewElement，並執行與 Vditor.preview 相同的 DOM 後處理。
 * 呼叫前 previewElement 應已掛載於文件樹中，以確保 highlightRender、anchorRender 與 after 回呼讀得到正確 DOM。
 */
export const applyPreviewDOM = (previewElement, html, merged) => {
    previewElement.innerHTML = html;
    previewElement.classList.add("vditor-reset");

    VditorCore.setContentTheme(merged.theme.current, merged.theme.path);
    if (merged.anchor === 1) {
        previewElement.classList.add("vditor-reset--anchor");
    }
    VditorCore.codeRender(previewElement, merged.hljs);
    VditorCore.highlightRender(merged.hljs, previewElement, merged.cdn);
    VditorCore.mathRender(previewElement, {
        cdn: merged.cdn,
        math: merged.math,
    });
    if (merged.render.media.enable) {
        VditorCore.mediaRender(previewElement);
    }
    if (merged.speech.enable) {
        VditorCore.speechRender(previewElement);
    }
    if (merged.anchor !== 0) {
        anchorRender(merged.anchor);
    }
    if (merged.after) {
        merged.after();
    }
    if (merged.lazyLoadImage) {
        VditorCore.lazyLoadImageRender(previewElement);
    }
    previewElement.addEventListener("click", (event) => {
        const spanElement = event.target instanceof Element ? event.target.closest("span") : null;
        if (spanElement && spanElement.closest(".vditor-toc")) {
            const headingElement = previewElement.querySelector("#" + spanElement.getAttribute("data-target-id"));
            if (headingElement) {
                window.scrollTo(window.scrollX, headingElement.offsetTop);
            }
        }
    });
};
