import VditorCore from "vditor";
import {buildLuteOptions, previewOptions} from "./options/default.js";
import {renderImageCaptionHTML} from "./previewRender.js";
import {canUseWorker, convertInWorker, isWorkerFallbackError} from "./worker/index.js";

export {Vditor} from "./Vditor.js";
export {VditorPreview} from "./VditorPreview.js";
export {VditorThemeProvider} from "./theme.js";
export {gfmTransform, linkTransform, previewTransform} from "./transforms/index.js";

/** Markdown 轉 HTML，優先於 Web Worker 執行以避免卡住主執行緒；跟預覽一樣套用 previewTransform（原生 md2html 不吃 transform） */
export const md2html = async (markdown, options = {}) => {
    const merged = previewOptions(options);
    // 使用端傳入自訂 JS renderers（函式無法 postMessage）或無 Worker 環境時，退回主執行緒同步轉換
    if (!options?.renderers && canUseWorker()) {
        try {
            const raw = await convertInWorker(markdown, merged.cdn, buildLuteOptions(options, merged)).promise;
            return merged.transform(renderImageCaptionHTML(raw, merged.markdown.imageCaption));
        } catch (error) {
            if (!isWorkerFallbackError(error)) {
                throw error;
            }
        }
    }
    return merged.transform(await VditorCore.md2html(markdown, merged));
};
