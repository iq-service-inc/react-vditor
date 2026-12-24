# Changelog

## [1.3.0](https://github.com/iq-service-inc/react-vditor/releases/tag/v1.3.0) (2026-12-24)

### feat

* `<VditorPreview>` 與 `md2html()` 的 Markdown 轉換改於 Web Worker 執行，超長內容（例如 2.5 萬字的單行文字）轉換時不再凍結畫面 ([e18ed9a](https://github.com/iq-service-inc/react-vditor/commit/e18ed9a), [c8ac5f6](https://github.com/iq-service-inc/react-vditor/commit/c8ac5f6))
  * 同時轉換相同內容時只執行一次，並快取近期的轉換結果
  * 環境不支援 Worker、Worker 遭 CSP 阻擋、`lute.min.js` 載入失敗或傳入自訂 `renderers` 時，自動退回主執行緒轉換
* `<VditorPreview>` 新增選用的 `loading`，於轉換期間顯示載入狀態；未傳入時保留原內容，直到新結果就緒後才替換 ([e18ed9a](https://github.com/iq-service-inc/react-vditor/commit/e18ed9a), [c8ac5f6](https://github.com/iq-service-inc/react-vditor/commit/c8ac5f6))

## [1.2.1](https://github.com/iq-service-inc/react-vditor/releases/tag/v1.2.1) (2026-12-03)

### feat

* 預設開啟字數統計（`counter.enable: true`），需關閉請傳入 `counter={{enable: false}}` ([69ae2e8](https://github.com/iq-service-inc/react-vditor/commit/69ae2e8))

## [1.2.0](https://github.com/iq-service-inc/react-vditor/releases/tag/v1.2.0) (2026-12-03)

### ⚠ BREAKING CHANGES

* `<VditorPreview>`、`md2html()` 與編輯器預覽區預設不再渲染 `br` 以外的 HTML 標籤，改為顯示成文字；需維持原行為請將 `htmlAsText` 設為 `false` ([6054d63](https://github.com/iq-service-inc/react-vditor/commit/6054d63))

### feat

* 新增 `htmlAsText` 選項（預設 `true`），`<Vditor>`、`<VditorPreview>`、`md2html()` 皆可設定；`getValue()` 與 `input` 回傳的 Markdown 不變 ([6054d63](https://github.com/iq-service-inc/react-vditor/commit/6054d63))
* wysiwyg 編輯區中 `br` 以外的 HTML 標籤（含 HTML 區塊）於載入、貼上、輸入時顯示成文字，不再渲染 ([d06bba9](https://github.com/iq-service-inc/react-vditor/commit/d06bba9))
* 不帶屬性的 `<br>`、`<br/>`、`<br />`、`</br>` 維持 vditor 原本的行為 ([6054d63](https://github.com/iq-service-inc/react-vditor/commit/6054d63))

## [1.1.1](https://github.com/iq-service-inc/react-vditor/releases/tag/v1.1.1) (2026-10-29)

### feat

* 編輯模式切換按鈕改用原生 `edit-mode` 的圖示與提示文字（依 `lang` 顯示「切換編輯模式」） ([528b756](https://github.com/iq-service-inc/react-vditor/commit/528b756))

## [1.1.0](https://github.com/iq-service-inc/react-vditor/releases/tag/v1.1.0) (2026-10-29)

### ⚠ BREAKING CHANGES

* 不再提供 ir 模式：`mode="ir"` 改用 `wysiwyg`，TypeScript 中傳入 `"ir"` 會報錯 ([8835cc6](https://github.com/iq-service-inc/react-vditor/commit/8835cc6))

### feat

* 工具列的 `edit-mode` 換成「分割預覽」切換按鈕，在 wysiwyg 與 sv 之間切換，sv 模式時標示為作用中 ([8835cc6](https://github.com/iq-service-inc/react-vditor/commit/8835cc6))
* `disabled()` 停用全部工具列按鈕（含 `more` 中的「預覽」等），`enable()` 時還原 ([8835cc6](https://github.com/iq-service-inc/react-vditor/commit/8835cc6))

## [1.0.4](https://github.com/iq-service-inc/react-vditor/releases/tag/v1.0.4) (2026-10-19)

### refactor

* 改用 vditor 4.0.1 的 `markdown.inlineMath: false` 停用行內數學式；啟用 `cache` 且未提供 `value` 時，快取內容的 `$…$` 不再載入 katex ([fc2379b](https://github.com/iq-service-inc/react-vditor/commit/fc2379b))
* `gfmTransform` 不再將行內數學式還原為 `$…$` ([fc2379b](https://github.com/iq-service-inc/react-vditor/commit/fc2379b))

### chore

* 升級 vditor 至 4.0.1 ([a4175e0](https://github.com/iq-service-inc/react-vditor/commit/a4175e0))

## [1.0.3](https://github.com/iq-service-inc/react-vditor/releases/tag/v1.0.3) (2026-10-12)

套件改由公司維護，名稱由 `@wyttime04/react-vditor` 改為 `@iqs/react-vditor`，程式碼與 1.0.2 相同。

## [1.0.2](https://github.com/iq-service-inc/react-vditor/releases/tag/v1.0.2) (2026-10-12)

### fix

* 修復 `<VditorPreview>` 在前一次渲染完成前更新 `value` 時，程式碼區塊不會上色 ([cf741d3](https://github.com/iq-service-inc/react-vditor/commit/cf741d3))

## [1.0.1](https://github.com/iq-service-inc/react-vditor/releases/tag/v1.0.1) (2026-10-12)

### fix

* 修正預覽的程式碼區塊背景 ([2511375](https://github.com/iq-service-inc/react-vditor/commit/2511375))

## [1.0.0](https://github.com/iq-service-inc/react-vditor/releases/tag/v1.0.0) (2026-10-07)

### ⚠ BREAKING CHANGES

* 移除自訂的 `upload-image` 按鈕，自訂 `toolbar` 須改用 `"upload"` ([dac5307](https://github.com/iq-service-inc/react-vditor/commit/dac5307))
* upload 按鈕、拖放與貼上預設只接受圖片，要上傳文件需設定 `upload.imageOnly: false` ([dac5307](https://github.com/iq-service-inc/react-vditor/commit/dac5307))

### feat

* 預設工具列改用 vditor 內建的 `upload` 按鈕，並新增 `upload.imageOnly`（預設 `true`） ([dac5307](https://github.com/iq-service-inc/react-vditor/commit/dac5307))
  * upload 按鈕、拖放與貼上只把圖片交給 `upload.handler`，`upload.accept` 可再限縮
  * 按鈕提示隨設定切換「上傳圖片」與「上傳圖片或文件」
  * `upload.accept` 改照 `<input accept>` 的規則比對，`image/png` 這類完整類型會精確比對
* 網址不合法的連結轉為純文字，作用於 `<VditorPreview>`、`md2html()` 與編輯器的預覽區；網址規則同 DOMPurify 的 `IS_ALLOWED_URI` ([5eab30d](https://github.com/iq-service-inc/react-vditor/commit/5eab30d))
* 新增匯出 `linkTransform` 與 `previewTransform`（依序套用 `gfmTransform`、`linkTransform`） ([ac07bc3](https://github.com/iq-service-inc/react-vditor/commit/ac07bc3), [5eab30d](https://github.com/iq-service-inc/react-vditor/commit/5eab30d))

## [0.1.0](https://github.com/iq-service-inc/react-vditor/releases/tag/v0.1.0) (2026-10-05)

首個版本，以 [vditor](https://github.com/Vanessa219/vditor) 4.0.0 為基礎，僅支援 GFM 並可於完全離線的環境運作。

### feat

* 新增 `<Vditor>` 編輯器元件，props 沿用 vditor 的 `IOptions` ([7d331c6](https://github.com/iq-service-inc/react-vditor/commit/7d331c6))
  * 支援受控用法：`input` 回傳的值傳回 `value` 時不會重新渲染，打字不會被打斷
  * `mode`, `lang`, `toolbar`, `icon`, `cdn`, `height` 變更時重建編輯器並保留內容；callback 一律呼叫最新傳入的函式
  * ref 提供 vditor 實例的方法，名稱與原生相同；編輯器就緒前的呼叫會暫存，就緒後依序執行
* 新增 `<VditorPreview>` 預覽元件與 `md2html()` ([7d331c6](https://github.com/iq-service-inc/react-vditor/commit/7d331c6))
* 僅支援 GFM：mermaid、數學式、echarts 等附加渲染一律停用，相關區塊以一般程式碼區塊呈現 ([7d331c6](https://github.com/iq-service-inc/react-vditor/commit/7d331c6))
* 新增 `light` / `dark` / `auto` 主題與 `VditorThemeProvider`；主題樣式局部化，同一頁面可混用不同主題 ([7d331c6](https://github.com/iq-service-inc/react-vditor/commit/7d331c6))
* 新增僅接受圖片的上傳按鈕 `upload-image`，並調整預設工具列 ([7d331c6](https://github.com/iq-service-inc/react-vditor/commit/7d331c6))
* 新增 webpack plugin `VditorAssetsPlugin`，輸出執行期所需的資源，不連線至任何 CDN ([7d331c6](https://github.com/iq-service-inc/react-vditor/commit/7d331c6))
* 新增 TypeScript 型別定義 ([7d331c6](https://github.com/iq-service-inc/react-vditor/commit/7d331c6))

### ci

* 新增 GitHub Pages 部署開發用畫面 ([7c5e1cc](https://github.com/iq-service-inc/react-vditor/commit/7c5e1cc))
* 新增以 npm trusted publishing 自動發佈套件 ([605432f](https://github.com/iq-service-inc/react-vditor/commit/605432f))
