# DevSide — Side-Panel Dev Workbench (v2.0)

A fast, **local-first, zero-telemetry** cross-browser Manifest V3 developer workbench built for **Microsoft Edge, Firefox, and Chrome/Brave/Arc** that lives right inside your browser's native Side Panel / Sidebar.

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

## Loading Locally

- **Edge / Chrome / Brave / Arc:** Open `edge://extensions` or `chrome://extensions` → enable **Developer mode** → **Load unpacked** → select `dist/chromium`.
- **Firefox:** Open `about:debugging#/runtime/this-firefox` → **Load Temporary Add-on…** → select `dist/firefox/manifest.json`.

---

## Privacy, Publishing & License

- **Privacy:** Local-first, zero telemetry, zero accounts. See [PRIVACY.md](./PRIVACY.md).
- **Free Publishing Guide (Edge Add-ons, Firefox AMO & GitHub):** See [STORE_LISTING.md](./STORE_LISTING.md).
- **License:** [MIT](./LICENSE).
