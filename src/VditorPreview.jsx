import * as React from "react";
import VditorCore from "vditor";
import {buildLuteOptions, previewOptions} from "./options/default.js";
import {applyPreviewDOM, ensurePreviewScripts, renderImageCaptionHTML} from "./previewRender.js";
import {themeClassName, useResolvedTheme} from "./theme.js";
import {canUseWorker, convertInWorker, getCachedHtml, isWorkerAbortError, isWorkerFallbackError} from "./worker/index.js";

/**
 * 只渲染 Markdown、不建立編輯器（包 Vditor.preview）。
 * 內容的 prop 叫 value 而不是 markdown：IPreviewOptions 已經有 markdown，是語法設定。
 * Markdown → HTML 優先於 Web Worker 執行，避免長段落阻塞主執行緒；轉換期間可透過 loading 顯示載入狀態。
 */
export const VditorPreview = (props) => {
    const {value, theme: themeProp, className, style, loading, ...options} = props;
    const theme = useResolvedTheme(themeProp);
    const elementRef = React.useRef(null);
    const optionsRef = React.useRef(options);
    optionsRef.current = options;
    const loadingRef = React.useRef(loading);
    loadingRef.current = loading;
    // 選項常常是每次 render 都新建的物件；用內容比較，避免每次 render 都重新渲染
    const optionsKey = JSON.stringify(options);

    const [rendering, setRendering] = React.useState(() => {
        if (!loading || !value) {
            return false;
        }
        const merged = previewOptions(options);
        if (options.renderers || !canUseWorker()) {
            return false;
        }
        return getCachedHtml(value, merged.cdn, buildLuteOptions(options, merged)) === undefined;
    });

    React.useEffect(() => {
        const container = elementRef.current;
        const currentOptions = optionsRef.current;
        const merged = previewOptions(currentOptions);
        let cancelled = false;
        let cancelWorker = null;

        const runFallback = () => {
            if (cancelled || !container) {
                return;
            }
            // 每次渲染使用新的子元素，隔離前一次 Vditor.preview 未完成的非同步處理（如程式碼上色）
            const target = document.createElement("div");
            container.replaceChildren(target);
            const {after} = merged;
            return Promise.resolve(VditorCore.preview(target, value, {
                ...merged,
                after: () => {
                    if (cancelled) {
                        return;
                    }
                    setRendering(false);
                    after?.();
                },
            })).catch((error) => {
                if (!cancelled) {
                    setRendering(false);
                }
                throw error;
            });
        };

        if (currentOptions.renderers || !canUseWorker()) {
            runFallback();
            return () => {
                cancelled = true;
            };
        }

        const luteOptions = buildLuteOptions(currentOptions, merged);
        const cached = getCachedHtml(value, merged.cdn, luteOptions);
        if (cached === undefined) {
            // 有傳 loading 時才清掉舊內容並顯示載入狀態；未傳 loading 則保留舊畫面直到新結果就緒，避免閃白與捲動位置歸零
            if (loadingRef.current) {
                container.replaceChildren();
            }
            setRendering(true);
        }

        const task = convertInWorker(value, merged.cdn, luteOptions);
        cancelWorker = task.cancel;

        // 語系與圖示腳本載入與 Worker 轉換平行進行，減少整體等待時間
        Promise.all([task.promise, ensurePreviewScripts(merged)]).then(([rawHtml]) => {
            if (cancelled) {
                return;
            }
            // 使用最新的 transform 與 after，與 <Vditor> 一致
            const latestMerged = previewOptions(optionsRef.current);
            const html = latestMerged.transform(renderImageCaptionHTML(rawHtml, latestMerged.markdown.imageCaption));
            const target = document.createElement("div");
            container.replaceChildren(target);
            setRendering(false);
            applyPreviewDOM(target, html, latestMerged);
        }).catch((error) => {
            if (cancelled || isWorkerAbortError(error)) {
                return;
            }
            if (isWorkerFallbackError(error)) {
                return runFallback();
            }
            setRendering(false);
            throw error;
        });

        return () => {
            cancelled = true;
            cancelWorker?.();
        };
    }, [value, optionsKey]);   // options 以內容比較（optionsKey），不放物件本身

    // 主題只看外層容器的 class（index.css 裡局部化的樣式），換主題不用重新渲染；
    // 內層的子元素交給預覽渲染，它會在上面加 vditor-reset
    const wrapperClassName = ["react-vditor-preview", themeClassName(theme), className].filter(Boolean).join(" ");
    return <div className={wrapperClassName} style={style}>
        {rendering && loading}
        <div ref={elementRef}/>
    </div>;
};
