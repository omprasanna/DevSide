# DevSide — Side-Panel Dev Workbench (v2.5)

A fast, **local-first, zero-telemetry** cross-browser Manifest V3 developer workbench built for **Microsoft Edge, Firefox, and Chrome/Brave/Arc** that lives right inside your browser's native Side Panel / Sidebar.

---

## Download & Install (100% Free)

| Browser | Channel | Status | Link |
|---|---|---|---|
| **Microsoft Edge** | Edge Add-ons Store | Live | [Install from Edge Add-ons](https://microsoftedge.microsoft.com/addons/detail/devside-%E2%80%94-sidepanel-dev-/kmklngcehanokcjgenmalidebmapkhfa) |
| **Mozilla Firefox** | Firefox Add-ons (AMO) | In Review | [View on Firefox Add-ons](https://addons.mozilla.org/en-US/firefox/addon/devside-side-panel-dev-workben/) *(in review)* |
| **Chrome / Brave / Arc / Vivaldi** | GitHub Releases (`.zip`) | Live | [Download Latest Release](https://github.com/omprasanna/devside/releases/latest) |

### 1. Microsoft Edge (Recommended — 1-Click Install)
1. Open the [DevSide Edge Add-ons page](https://microsoftedge.microsoft.com/addons/detail/devside-%E2%80%94-sidepanel-dev-/kmklngcehanokcjgenmalidebmapkhfa).
2. Click **Get** → **Add extension**.
3. Click the **DevSide** icon in Edge's toolbar to open the native Side Panel.

### 2. Chrome / Brave / Arc / Vivaldi (From GitHub Releases)
1. Download **`devside-chromium-v*.zip`** from [GitHub Releases](https://github.com/omprasanna/devside/releases/latest).
2. Extract the `.zip` into a permanent folder (do not delete this folder after loading).
3. Open `chrome://extensions` (or `brave://extensions` / `vivaldi://extensions`).
4. Toggle **Developer mode** on (top-right).
5. Click **Load unpacked** and select the extracted folder.
6. Pin and click the **DevSide** toolbar icon to open the Side Panel.

### 3. Mozilla Firefox
- **Store Install *(In Review)*:** Once AMO approval completes, install in 1 click from [Firefox Add-ons (AMO)](https://addons.mozilla.org/en-US/firefox/addon/devside-side-panel-dev-workben/).
- **Try Now (While in Review):**
  1. Download **`devside-firefox-v*.zip`** from [GitHub Releases](https://github.com/omprasanna/devside/releases/latest) and extract it.
  2. Open `about:debugging#/runtime/this-firefox` in Firefox.
  3. Click **Load Temporary Add-on…** and select `manifest.json` inside the extracted folder.
  4. Click the **DevSide** toolbar icon to toggle the Firefox Sidebar.

---

## 16 Built-In Tools (4 Categories + `Ctrl+K` Command Palette)

### Inspect & Capture
- **Screenshot Studio + Full-Tab Annotator (`Alt+5`)** — Firefox-style **Visible**, **Full Page** scroll-stitch (auto-hides fixed/sticky headers), and **Select Region / Hover Element** capture + Copy PNG, Download PNG/WebP, and full-tab **Annotator & Blur/Redact** (`editor.html`) with Arrows, Boxes, Pen, irreversible Pixelate Redact, Text, Crop, and Undo/Redo.
- **Lighthouse Page Audit (`Alt+6`)** — Cross-browser 0–100 audit gauges for **Performance (TTFB/FCP/LCP/CLS/DOM)**, **Accessibility (WCAG AA contrast/alt/labels)**, **Best Practices**, and **SEO**—zero debugging banner, click-to-highlight offending elements on the page, and Markdown/JSON/HTML report export.
- **Color & Font Inspector (`Alt+4`)** — Native `EyeDropper` (Edge/Chrome) + Page Pixel Magnifier loupe fallback (Firefox), HEX/RGB/HSL copy, WCAG contrast badges, 12-color history, and click-to-inspect page typography & colors.
- **CSS Layout & Spacing Debugger** — Pesticide-style box outlines, horizontal-overflow culprit finder, live Viewport + Tailwind/Bootstrap breakpoint badge, and Two-Element pixel spacing ruler (`ΔX / ΔY`).
- **Meta & Social Card Preview** — Live Google Search, X/Twitter, LinkedIn, and Slack/Discord previews from active tab metadata + live sandbox editor & copyable HTML `<meta>` snippet.

### Web & API
- **Pro-Lite API Tester (`Alt+7`)** — Full HTTP client (`GET/POST/PUT/PATCH/DELETE/HEAD/OPTIONS`), Query Params, Headers, Auth (`Bearer` with 1-click JWT Decoder handoff, `Basic`, `API Key`), JSON/Form/Raw Body, Pretty JSON viewer, **Import cURL**, Copy as cURL/`fetch()`, optional CORS unlock, and local **History & Saved Collections** (JSON import/export).
- **Page Storage & Cookies (`Alt+8`)** — Inspect, search, edit, export, and clear active tab `localStorage`, `sessionStorage`, and non-HttpOnly `document.cookie`.
- **URL & Query Inspector (`Alt+9`)** — Grab active tab URL or paste any URL, toggle/edit/add query params cleanly while preserving credentials.

### Data & Code
- **JSON Formatter & Tree (`Alt+1`)** — Format (2/4 spaces), minify, Line:Col syntax errors, searchable collapsible tree view.
- **JWT Decoder (`Alt+2`)** — Offline UTF-8 Base64URL decode of Header/Payload/Signature + local `iat`/`nbf`/`exp` dates & live Valid/Expired badges.
- **Regex Tester (`Alt+3`)** — Web Worker isolated ReDoS-safe evaluation (`1000ms` timeout), `g/i/m/s/u` chips, live match highlights, capture groups, and 6 presets.
- **Text & JSON Diff** — Inline unified diff with `+`/`-` stats and optional canonical JSON key sorting.

### Utils & Notes
- **Encoders & Hashing** — Base64 (standard & URL-safe), URL, HTML entities, Web Crypto SHA-1/256/384/512.
- **Timestamp & Cron** — Live Unix ticker, seconds/ms/ISO converter, 5-field Cron parser with next 5 runs.
- **ID & Secret Generator** — Bulk CSPRNG UUID v4, ULID, NanoID, Hex tokens, and high-entropy passwords.
- **Dev Scratchpad** — Multi-note local Markdown scratchpad with XSS-safe preview & `.md` export.
- **Right-Click "Inspect in DevSide"** — Highlight any JSON, JWT, cURL command, URL, Hex color, or Unix timestamp on any webpage to open it directly in the matching tool.

---

## Development & Build Commands

Requires **Node.js 20+**.

```bash
npm install
npm run dev        # Preview sidepanel locally at http://localhost:5173/sidepanel.html
npm run typecheck  # Strict TypeScript checking
npm run test       # Run Vitest unit test suite
npm run build      # Generate PNG icons + build dist/chromium/ and dist/firefox/
npm run zip:all    # Package Chromium, Firefox, and AMO Source archives in release/
```

---

## Loading Locally (From Source)

- **Edge / Chrome / Brave / Arc:** Open `edge://extensions` or `chrome://extensions` → enable **Developer mode** → **Load unpacked** → select `dist/chromium`.
- **Firefox:** Open `about:debugging#/runtime/this-firefox` → **Load Temporary Add-on…** → select `dist/firefox/manifest.json`.

---

## Privacy, Publishing & License

- **Privacy:** Local-first, zero telemetry, zero accounts. See [PRIVACY.md](./PRIVACY.md).
- **Free Publishing Guide (Edge Add-ons, Firefox AMO & GitHub):** See [STORE_LISTING.md](./STORE_LISTING.md).
- **License:** [MIT](./LICENSE).
