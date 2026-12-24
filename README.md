# @iqs/react-vditor

[![GitHub](https://img.shields.io/badge/GitHub-iq--service--inc%2Freact--vditor-24292f?logo=github)](https://github.com/iq-service-inc/react-vditor)
[![npm](https://img.shields.io/npm/v/@iqs/react-vditor)](https://www.npmjs.com/package/@iqs/react-vditor)
[![license](https://img.shields.io/npm/l/@iqs/react-vditor)](https://github.com/iq-service-inc/react-vditor/blob/main/LICENSE)
[![vditor](https://img.shields.io/npm/dependency-version/@iqs/react-vditor/vditor)](https://github.com/Vanessa219/vditor)
[![react](https://img.shields.io/npm/dependency-version/@iqs/react-vditor/peer/react)](#compatibility)

**English** | [繁體中文](./README.zh-TW.md)

A React wrapper around [vditor](https://github.com/Vanessa219/vditor) 4.0.1, **scoped strictly to GitHub Flavored Markdown (GFM) and designed to run completely offline**.

- Non-GFM renderers (Mermaid, math expressions, ECharts, etc.) are always disabled; such blocks render as plain code blocks.
- Runtime assets are loaded exclusively from same-origin paths — zero external CDN requests.
- `<VditorPreview>` and `md2html()` run Markdown-to-HTML conversion in a Web Worker, so converting very long content does not freeze the page (falls back to the main thread when Web Workers are unavailable).

**Online Demo**: [iq-service-inc.github.io/react-vditor](https://iq-service-inc.github.io/react-vditor/)

**NPM Package**: [@iqs/react-vditor](https://www.npmjs.com/package/@iqs/react-vditor)

## Compatibility

| Requirement | Version |
|---|---|
| React | 16.9 – 19 (`peerDependencies`; automated tests run on React 16.9) |
| webpack | ^5.76.0 (when using `VditorAssetsPlugin`) |

## Installation

```sh
npm install @iqs/react-vditor
```

### Configure webpack

Add `VditorAssetsPlugin` to your webpack config. It emits the runtime assets required by vditor (Lute, i18n, icons, highlight.js, and emoji images — ~4.8 MB total) into `vditor/` under your webpack output directory.

```js
// webpack.config.js
const VditorAssetsPlugin = require("@iqs/react-vditor/webpack-plugin");

module.exports = {
    // ...
    module: {rules: [{test: /\.css$/, use: ["style-loader", "css-loader"]}]},
    plugins: [new VditorAssetsPlugin()],
};
```

Components automatically resolve these assets using webpack's `publicPath` with no extra configuration. If you host the assets at a custom location, pass the URL of the `vditor/` directory via the `cdn` prop; vditor loads files from `${cdn}/dist/...`.

### Import Styles

```js
import "@iqs/react-vditor/index.css";
```

`index.css` bundles vditor's base stylesheet along with this package's component-scoped `light` and `dark` theme styles.

## Usage

```jsx
import {Vditor, VditorPreview, md2html} from "@iqs/react-vditor";
import "@iqs/react-vditor/index.css";

// Editor
const ref = useRef(null);
<Vditor ref={ref} value={markdown} input={setMarkdown}/>

// Preview-only renderer (no editor instance)
<VditorPreview value={markdown}/>

// Convert Markdown to HTML
const html = await md2html(markdown);
```

## API

### `<Vditor>`

Accepts vditor's `IOptions` ([official docs](https://github.com/Vanessa219/vditor#options)), plus `className`, `style`, and `htmlAsText` (see [Differences from Native Vditor Defaults](#differences-from-native-vditor-defaults)).
`theme` uses this package's `"light" | "dark" | "auto"` values (see [Theming](#theming)).
Callbacks keep vditor's original names such as `input`, `after`, `focus`, and `blur`.

#### Prop Change Behavior

vditor is inherently uncontrolled and reads most options only once at initialization. `<Vditor>` handles prop updates as follows:

| Props | Behavior on Change | Notes |
|---|---|---|
| `mode`, `lang`, `toolbar`, `icon`, `cdn`, `height` | Recreates the editor while preserving content | Undo history, cursor position, and `disabled` state are not preserved; avoid changing these frequently during editing.<br>`toolbar` is compared by value, so passing a new array on each render will not trigger recreation; however, changing only a button's `click` callback will not take effect |
| `value` | Re-renders the editor when different from the current content | Works as a controlled component: feeding the value emitted by `input` back into `value` will not re-render or interrupt typing.<br>External updates to `value` re-render the entire editing area and reset cursor position |
| `theme` | Updates editor chrome, content theme, and code highlighting together | Does not recreate the editor |
| `className`, `style` | Applied immediately to the outer wrapper element | |
| Callbacks: `after`, `input`, `focus`, `blur`, `keydown`, `esc`, `ctrlEnter`, `select`, `unSelect`, `customWysiwygToolbar`, `customWysiwygMobileToolbar` | Always invokes the latest function passed in | Safe to pass inline functions without `useCallback`; does not trigger recreation |
| Others (e.g. `placeholder`, `upload`, `preview`, `counter`, `hint`) | Not applied after mount | Logs a one-time console warning in development; change the component's `key` to recreate the editor.<br>**Functions nested inside option objects are also read only once** (e.g. `upload.handler`): use a ref if they access changing state |

#### ref

The ref exposes vditor instance methods so you can control the editor externally (e.g. inserting text, reading content, or disabling input).
Method names and signatures match native vditor; see [vditor methods documentation](https://github.com/Vanessa219/vditor#methods) for details.

```jsx
const editorRef = useRef(null);

<Vditor ref={editorRef}/>
<button onClick={() => editorRef.current.insertValue("**bold**")}>Insert Bold</button>
<button onClick={() => console.log(editorRef.current.getValue())}>Get Value</button>
```

**Available Methods**

| Category | Method | Description |
|---|---|---|
| Content | `getValue()` | Returns the current Markdown string |
| | `setValue(markdown, clearStack?)` | Replaces all content; clears undo history when `clearStack` is `true` |
| | `insertValue(value, render?)` | Inserts content at the cursor, rendering Markdown by default |
| | `insertMD(md)` | Inserts Markdown at the cursor |
| | `updateValue(value)` | Replaces the current selection |
| | `deleteValue()` | Deletes the current selection |
| | `getHTML()` | Returns the rendered HTML |
| | `html2md(html)` | Converts HTML to Markdown |
| | `exportJSON(markdown)` | Converts Markdown to an AST JSON string |
| Editor State | `focus()`, `blur()` | Focuses / blurs the editor |
| | `disabled()`, `enable()` | Disables / re-enables the editor |
| | `getCurrentMode()` | Returns the active edit mode (`wysiwyg` / `sv`) |
| | `clearStack()` | Clears the undo/redo stack |
| | `isUploading()` | Returns whether an upload is in progress |
| Cursor & Selection | `getSelection()` | Returns the currently selected text |
| | `getCursorPosition()` | Returns the cursor position on screen |
| | `insertEmptyBlock(position)` | Inserts an empty block before or after the current block |
| Preview | `renderPreview(value?)` | Re-renders the preview pane |
| | `setPreviewMode(mode)` | Sets split-view preview mode (`both` / `editor`) |
| UI | `tip(text, time?)` | Displays a toast message; stays visible when `time` is `0` |
| | `updateToolbarConfig(options)` | Updates toolbar configuration (e.g. hide or pin) |
| Cache | `clearCache()`, `disabledCache()`, `enableCache()` | Clears / disables / enables localStorage cache |
| Comments | `getCommentIds()`, `hlCommentIds(ids)`, `unHlCommentIds(ids)`, `removeCommentIds(ids)` | Reads, highlights, unhighlights, or removes comments (`wysiwyg` mode with `comment` enabled only) |

**Omitted Methods**

| Method | Reason | Alternative |
|---|---|---|
| `destroy()` | Managed automatically on unmount | Unmount the component |
| `setTheme()` | Native `setTheme` injects a page-global theme stylesheet that affects all instances | Use the `theme` prop or `VditorThemeProvider` (see [Theming](#theming)) |

**Using `ref` Before the Editor Is Ready**

vditor initializes asynchronously — it loads locale scripts and the Markdown engine before firing `after`. To let you call ref methods immediately (for example inside `useEffect`) without waiting for `after`, the component handles early calls automatically:

| Called Method | Behavior Before Ready |
|---|---|
| Void commands (`setValue`, `insertValue`, `focus`, `disabled`, etc.) | Queued and replayed in order once ready |
| `getValue()` | Returns the current `value` prop |
| `getCurrentMode()` | Returns the `mode` prop (defaults to `wysiwyg`) |
| Other query methods (`getHTML()`, `getSelection()`, etc.) | Returns `undefined`; wait for the `after` callback if you need the live result |

```jsx
useEffect(() => {
    // Editor may still be initializing; calls are queued and executed once ready
    editorRef.current.setValue(draft);
    editorRef.current.focus();
}, []);
```

### `<VditorPreview>`

Accepts `Vditor.preview`'s `IPreviewOptions`, plus `value` (Markdown to render), `loading` (optional `ReactNode` shown while converting in the background; when omitted, the previous content remains visible until the new output is ready to avoid blank flashes), `className`, `style`, and `htmlAsText`.
`theme` works the same as on `<Vditor>` (see [Theming](#theming)). `mode` is omitted because it is only used by non-GFM renderers.

Markdown-to-HTML conversion runs in a Web Worker by default so long paragraphs do not block the main thread. When Web Workers are unavailable, blocked (e.g. by CSP), fail to load, or custom `renderers` are provided, it automatically falls back to synchronous conversion on the main thread.

### `md2html(markdown, options?)`

Converts Markdown to HTML and returns `Promise<string>`. Applies `previewTransform` so non-GFM blocks and invalid link URLs are handled identically to `<VditorPreview>` (native `Vditor.md2html` ignores `transform`). `options` accepts the same preview options as `<VditorPreview>`, including `htmlAsText`.
Like `<VditorPreview>`, conversion runs in a Web Worker with automatic main-thread fallback, and shares in-flight deduplication and a bounded recent LRU cache with `<VditorPreview>` to avoid converting identical content twice.

### `gfmTransform`, `linkTransform`, `previewTransform`

HTML post-processing helpers with signature `(html: string) => string`:

| Function | Description |
|---|---|
| `gfmTransform` | Converts non-GFM blocks (Mermaid, math, etc.) into standard plain code blocks |
| `linkTransform` | Strips links with disallowed URL schemes down to plain text (see [Differences from Native Vditor Defaults](#differences-from-native-vditor-defaults)) |
| `previewTransform` | Applies `gfmTransform` followed by `linkTransform`; used by `<VditorPreview>`, `md2html()`, and the editor's preview pane |

## Theming

`<Vditor>` and `<VditorPreview>` support `light`, `dark`, and `auto` (tracks OS `prefers-color-scheme` and updates live when the system setting changes).

### Per-Component Theme

Pass the `theme` prop directly:

```jsx
<Vditor value={markdown} theme="dark"/>
<VditorPreview value={markdown} theme="light"/>
```

### Syncing Multiple Components

Wrap a page or your entire app in `VditorThemeProvider`. Every descendant `<Vditor>` and `<VditorPreview>` without an explicit `theme` prop inherits its value and updates in sync:

```jsx
import {VditorThemeProvider} from "@iqs/react-vditor";

const App = () => {
    // Theme state and persistence (e.g. localStorage or user preferences) are managed by your app
    const [theme, setTheme] = useState(() => localStorage.getItem("theme") || "auto");
    useEffect(() => localStorage.setItem("theme", theme), [theme]);

    return <VditorThemeProvider theme={theme}>
        <Routes/>
    </VditorThemeProvider>;
};
```

- App-wide theme: place `VditorThemeProvider` at your application root
- Single-page theme: place `VditorThemeProvider` at the top of that page

### Resolution Precedence

1. Component's own `theme` prop
2. Nearest ancestor `VditorThemeProvider`
3. Default: `light`

### Theme Styles

| Element | `light` | `dark` |
|---|---|---|
| Editor chrome | vditor `classic` | vditor `dark` |
| Content theme | vditor `light` | vditor `dark` |
| Syntax highlighting | highlight.js `github` (loaded globally by vditor) | highlight.js `github-dark` |
| Preview code block background | `#f6f8fa` | `#0d1117` (`github-dark`) |
| `<VditorPreview>` background | unset | `#2f363d` (matches vditor's dark editor surface) |

### Notes

- Component themes are fully isolated — you can mix `light` and `dark` instances on the same page. Native vditor injects a single page-wide `<link>` for content themes; this package scopes both themes into `index.css` via `react-vditor--light` / `react-vditor--dark` wrapper classes without raising selector specificity, matching native styling (aside from the preview code block background listed above).
- Switching themes never recreates the editor.
- The `theme` prop replaces native vditor's `theme` (`classic` / `dark`) and `preview.theme` options; `setTheme` is omitted from `ref`.

## Toolbar

### Default Toolbar

```js
[
    "headings", "bold", "italic", "strike", "link", "|",
    "list", "ordered-list", "check", "outdent", "indent", "|",
    "quote", "line", "code", "inline-code", "insert-before", "insert-after", "|",
    "upload", "table", "|",
    "undo", "redo", "|",
    "fullscreen", "edit-mode",
    {name: "more", toolbar: ["both", "outline", "preview"]},
]
```

Compared to vditor's default toolbar:

- Removed `export` (hardcoded CDN requests), `devtools` (depends on ECharts), and `info` (hardcoded unpkg image URLs)
- Removed `emoji`, `record`, `code-theme`, `content-theme`, and `help`
- Replaced `edit-mode` with a toggle button between WYSIWYG and Split View (see [Edit Modes](#edit-modes))
- Calling `disabled()` disables every toolbar button (native vditor only disables editing buttons, leaving items like Preview inside `more` clickable); `enable()` restores them

Passing a custom `toolbar` prop replaces the default toolbar completely.

### Edit Modes

Only `wysiwyg` (WYSIWYG) and `sv` (Split View) modes are provided; `ir` (Instant Rendering) is removed.

- The `edit-mode` toolbar button acts as a toggle between `wysiwyg` and `sv` (keeping native icon and tooltip), highlighted as active in `sv` mode
- Calling `disabled()` or entering preview mode disables the toggle button just like native `edit-mode`
- Shortcuts `Ctrl / ⌘ + Alt + 7` and `9` switch to `wysiwyg` and `sv`; `Ctrl / ⌘ + Alt + 8` (`ir`) is blocked
- Passing `mode="ir"` automatically falls back to `wysiwyg`
- The toggle button switches modes by dispatching the shortcut event, so your `keydown` callback also observes it

### File Uploads

Files added via the `upload` toolbar button, drag-and-drop, or paste are routed to `upload.handler`. Only images are accepted by default.

#### Example

```jsx
const editorRef = useRef(null);

<Vditor
    ref={editorRef}
    upload={{
        handler: async (files) => {
            for (const file of files) {
                const url = await uploadToServer(file);   // Implement upload in your app
                editorRef.current.insertValue(`![${file.name}](${url})`);
            }
            return null;   // Returning a string displays it as a toast tip
        },
    }}
/>
```

To allow non-image documents as well, set `upload.imageOnly` to `false`:

```jsx
<Vditor upload={{handler, imageOnly: false, accept: "image/*,.pdf"}}/>
```

#### Behavior

1. Files are filtered by `upload.imageOnly` and `upload.accept`; only matching files are passed to `upload.handler`
2. If no files match, `handler` is not called and a "file type not allowed" tip is shown
3. Returning a non-empty string from `handler` shows it as an editor tip (e.g. `"File too large"`)

Inserting Markdown image or link syntax is handled inside `handler` (for example via `editorRef.current.insertValue`).

#### Related Options

| Option | Description |
|---|---|
| `upload.imageOnly` | Added by this package (default `true`): accepts images only, and the button tooltip reads "Upload image" (localized for `zh_TW`, `zh_CN`, and `en_US`; English for other locales). Set to `false` to filter solely by `upload.accept` and use vditor's default tooltip |
| `upload.accept` | Same syntax as `<input accept>`, e.g. `image/png,.pdf`. When `imageOnly` is `true`, this narrows allowed image types further; when `false` and unset, all types are allowed |
| `upload.handler` | Processes uploaded files. Filtering above applies only to `handler`; if using vditor's `upload.url`, vditor enforces `upload.accept` directly |
| `upload.multiple` | When `true` (vditor default), multiple files can be selected at once; otherwise only a single file is allowed |
| Custom toolbar item object | Customize tooltip or icon with `{name: "upload", tip: "…", icon: "<svg>…</svg>"}`. Explicit fields take precedence over defaults; a custom `tip` is static and will not change with `lang` |

#### Limitations

- When `upload.handler` is used, vditor does not enforce `upload.max` file size limits — validate file sizes in your `handler`
- When `upload.multiple` is not `true`, vditor slices to the first file before filtering, so dropping multiple files at once may reject all of them
- `upload` options are read only once at mount (see [Prop Change Behavior](#prop-change-behavior))

## Differences from Native Vditor Defaults

| Option | Default | Notes |
|---|---|---|
| `mode` | `wysiwyg` | Native vditor defaults to `ir`. Only `wysiwyg` / `sv` are supported (see [Edit Modes](#edit-modes)) |
| `lang` | `zh_TW` | |
| `theme` | `light` | Supports `light` / `dark` / `auto` (see [Theming](#theming)) |
| `toolbar` | See [Default Toolbar](#default-toolbar) | |
| `cache` | `{enable: false}` | Native vditor requires `cache.id` whenever cache is enabled |
| `counter.enable` | `true` | Shows character counter; native vditor defaults to `false` |
| `upload.imageOnly` | `true` | Added by this package: accepts images only (see [File Uploads](#file-uploads)) |
| `preview.markdown.footnotes` | `false` | Footnotes are not part of GFM |
| `preview.markdown.codeBlockPreview`, `mathBlockPreview` | `false` | Disables code/math block preview panels in `wysiwyg` / `ir` to avoid loading Mermaid and math renderers |
| `preview.render.media.enable` | `false` | Does not embed video/audio links as iframes |
| `preview.transform` | Converts non-GFM blocks to plain code blocks and strips disallowed link URLs | Allowed URL rule matches DOMPurify's `IS_ALLOWED_URI` (`http(s)`, `mailto`, `tel`, relative paths, etc.). User-supplied `transform` runs afterward |
| `preview.theme.current` | `""` (locked) | Content themes are controlled via `theme` instead of vditor's page-global `<link>` |
| `preview.markdown.inlineMath` | `false` | Treats inline `$…$` as plain text (math is not part of GFM) |
| `htmlAsText` | `true` | Added by this package (available on `<Vditor>`, `<VditorPreview>`, and `md2html()`): HTML tags other than `<br>` render as literal text in WYSIWYG, `<VditorPreview>`, `md2html()`, and editor previews (formatting may not mirror raw source) without altering `getValue()` or `input`. Attribute-less `<br>`, `<br/>`, `<br />`, and `</br>` keep native vditor behavior (`<br>` with attributes renders as text); inline code and code blocks are untouched. Implemented for previews via `renderers.renderInlineHTML` and `renderers.renderHTMLBlock` and can be overridden with custom renderers |

## XSS Protection

Built-in protections:

| Layer | What It Handles |
|---|---|
| Lute `sanitize` (enabled by default in vditor) | Strips `<script>`, `<style>`, `on*` event attributes, and `javascript:` URLs |
| `linkTransform` | Converts links with disallowed URL schemes to plain text (see [Differences from Native Vditor Defaults](#differences-from-native-vditor-defaults)) |

Elements such as `<iframe>`, `<embed>`, `<form>`, and `style` attributes are still permitted by Lute. We recommend layering an HTML sanitizer such as DOMPurify via `transform`:

```jsx
import DOMPurify from "dompurify";

// iframe, embed, and object are removed by DOMPurify by default; forbid form tags and style explicitly
const sanitize = (html) => DOMPurify.sanitize(html, {
    FORBID_TAGS: ["form", "button", "textarea", "select"],
    FORBID_ATTR: ["style"],
});

<Vditor preview={{transform: sanitize}}/>
<VditorPreview value={markdown} transform={sanitize}/>
const html = await md2html(markdown, {transform: sanitize});
```

- Your `transform` runs after `previewTransform`
- Task list checkboxes render as `<input type="checkbox">`: keep `input` allowed if you use task lists, or add `input` to `FORBID_TAGS` if you do not
- Code block copy buttons and syntax highlighting are applied by vditor after `transform`, so they are unaffected
- `<Vditor>`'s `preview.transform` applies only to preview panes (`sv` split preview and preview mode); `wysiwyg` / `ir` editing surfaces do not run `transform`

## Known Limitations

- Code blocks inside `wysiwyg` / `ir` editing surfaces are not syntax-highlighted (due to disabling preview panels); `sv` preview panes and `<VditorPreview>` still highlight code blocks
- Disallowed link URL stripping applies only to `<VditorPreview>`, `md2html()`, and editor preview panes; `wysiwyg` / `ir` editing surfaces do not apply `transform`, so those links are still shown there
- `$$ … $$` blocks render as plain code blocks (Lute does not provide an option to disable block math parsing)
- Emoji shortcodes like `:smile:` convert to Unicode characters and YAML front matter renders as a code block; both are kept despite being outside strict GFM
- The edit-mode toggle relies on vditor's internal mode-switching shortcut (vditor does not expose a public mode-switch API)
- vditor always loads highlight.js's `github.min.css` globally regardless of configuration; `light` theme uses it directly while `dark` theme overrides it with slightly higher-specificity scoped rules

## Development

```sh
npm install
npm start            # Start dev playground at http://localhost:9000 (loads src/ directly and reloads automatically)
npm run preview      # Run npm run build and serve dev playground in production mode (matches GitHub Pages)
npm run build        # Compile src/ .js/.jsx to dist/ with Babel, plus index.d.ts and index.css (via scripts/css.cjs)
npm run build:page   # Run npm run build and bundle dev/dist/ for GitHub Pages deployment
npm run test:types   # Type-check hand-written src/index.d.ts against test/types/usage.jsx using tsc
npm test             # Build test app, run type checks, and execute Puppeteer test suite (React 16.9)
```

### Dev Playground

`dev/` provides an interactive playground showcasing `<Vditor>`, `<VditorPreview>`, `md2html()`, and live editor event logs.
You can switch themes via `VditorThemeProvider` and test ref methods (`insertValue`, `disabled` / `enable`, `getValue`).
Uploaded images (toolbar, drag-and-drop, paste) are previewed locally via `blob:` URLs without a backend.

`dev/main.jsx` imports `"@iqs/react-vditor"` and `"@iqs/react-vditor/index.css"` just like a consumer app; `dev/webpack.config.cjs` resolves the source based on webpack mode:

| Mode | Command | Package Source |
|---|---|---|
| `development` | `npm start` | `src/` directly; `index.css` is generated on the fly by `dev/index.css.cjs` (no prior build needed) |
| `production` | `npm run preview`, `npm run build:page` | `dist/` produced by `npm run build`, resolved via `package.json` `exports` |

Pushes to `main` trigger `.github/workflows/deploy-pages.yaml`, which runs `npm run build:page` and deploys `dev/dist/` to GitHub Pages.
Before first use, set **Settings → Pages → Source** to **GitHub Actions**.

### Types

Source code is written in `.js` / `.jsx` with hand-written TypeScript definitions in `src/index.d.ts`. Whenever you modify component props or ref methods, update `src/index.d.ts` and add matching coverage in `test/types/usage.jsx`; `npm run test:types` verifies both stay in sync.

### Testing

The Puppeteer test suite asserts zero external network requests, zero 404s, and zero uncaught page errors across all scenarios. If Puppeteer has not downloaded its bundled browser, tests automatically fall back to system-installed Chrome.

### Publishing

Packages are published automatically via `.github/workflows/publish-npm.yaml` using npm trusted publishing (OIDC) when a GitHub Release is published.

1. Run `npm version <patch|minor|major> --no-git-tag-version` to bump `package.json` and `package-lock.json`
2. Update `CHANGELOG.md`
3. Run `git commit -am "chore(release): <version>"` and `git tag v<version>`
4. Run `git push origin main v<version>`
5. Create a GitHub Release from that tag

The workflow checks that the release tag matches `package.json`, runs tests and build, and publishes to the `latest` dist-tag.

> **Pre-releases**
>
> - In step 1, run `npm version prerelease --preid alpha --no-git-tag-version` (e.g. `0.1.0-alpha.1` → `0.1.0-alpha.2`) or specify an explicit version such as `npm version 0.2.0-alpha.0 --no-git-tag-version`
> - In step 5, check **"Set as a pre-release"** when creating the GitHub Release
> - The dist-tag is derived from the prerelease identifier (e.g. `1.0.0-beta.0` publishes to `beta` without changing `latest`)
> - Running `npm version patch` on a prerelease promotes it to the stable version (e.g. `0.1.0-alpha.2` → `0.1.0`)

Before first use, configure Trusted Publishing on npmjs.com for this repository with workflow filename `publish-npm.yaml` and enable `npm publish`.
