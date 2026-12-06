# DevSide v2.0 — Free Store Listing & Submission Guide (₹0 Stack)

> Single source of truth for publishing **DevSide — Side-Panel Dev Workbench** for free on **Microsoft Edge Add-ons**, **Firefox Add-ons (AMO)**, and **GitHub Releases** (Chrome/Brave/Arc).

- **Extension Name:** DevSide — Side-Panel Dev Workbench
- **Version:** `2.0.0`
- **Category:** Developer Tools
- **Cost:** ₹0 (Edge Partner Center = Free, Firefox AMO = Free, GitHub Releases = Free)
- **Privacy Policy URL:** `https://github.com/omprasanna/DevToolkit/blob/main/PRIVACY.md`
- **Homepage / Support URL:** `https://github.com/omprasanna/DevToolkit`
- **Firefox Gecko ID:** `devside@omprasanna.github.io`

---

## Store Copy (Ready to Paste)

### Short Description (≤ 132 characters)
Side-panel dev workbench: Full-page screenshots, Lighthouse audit, API tester, JSON, JWT, Regex, Color, Storage & Layout.

### Full Description
DevSide turns your browser's native side panel into a fast, local-first 16-tool developer workbench—with zero accounts, zero tracking, and zero telemetry.

**Inspect & Capture:**
- **Screenshot Studio + Full-Tab Annotator & Redact:** Capture the visible viewport, stitch full scrolling pages (automatically handling sticky headers), or pick any element/custom region. Copy PNG, download PNG/WebP, or open the full-tab Annotator to draw arrows, boxes, text, crop, and irreversibly blur/pixelate sensitive tokens before sharing.
- **Lighthouse Page Audit:** Run instant 0–100 audits across Performance (TTFB, FCP, LCP, CLS, DOM size), Accessibility (WCAG AA contrast, alt text, labels, landmarks), Best Practices, and SEO—without any browser debugging banner. Click any failing item to highlight it on the page, or export Markdown/JSON/HTML reports.
- **Color & Font Inspector:** Pick screen colors (or use the built-in Page Pixel Magnifier on Firefox), copy HEX/RGB/HSL with WCAG contrast badges and 12-color history, and click any page element to inspect computed typography and colors.
- **CSS Layout & Spacing Debugger:** Toggle Pesticide-style box outlines, pinpoint horizontal-overflow culprits, show a live viewport + Tailwind/Bootstrap breakpoint badge, and measure exact pixel gaps between any two elements.
- **Meta & Social Card Preview:** Preview how the active page appears on Google Search, X/Twitter, LinkedIn, and Slack/Discord, inspect missing Open Graph tags, and copy clean HTML meta snippets.

**Web & API:**
- **Pro-Lite API Tester:** Send GET/POST/PUT/PATCH/DELETE requests with Query Params, Headers, Bearer/Basic/API Key Auth, JSON/Form/Raw bodies, response timing & pretty JSON viewer, cURL import, copy as cURL/`fetch()`, and local Request History & Saved Collections.
- **Page Storage & Cookies Inspector:** View, search, edit, export, and clear active tab `localStorage`, `sessionStorage`, and JavaScript-accessible cookies.
- **URL & Query Inspector:** Parse any URL (or grab the active tab URL) into editable query parameters while preserving credentials.

**Data, Code & Utilities:**
- **JSON Formatter & Collapsible Tree Viewer** with Line:Col syntax errors and search
- **JWT Decoder** with offline Base64URL claims & live expiration badges
- **Regex Tester** with live color-coded highlights, presets, and timeout protection
- **Text & JSON Diff Checker** with optional canonical JSON key sorting
- **Encoders & Hashing** (Base64, URL, HTML entities, SHA-1/256/384/512)
- **Timestamp & Cron Helper** (live Unix ticker + 5-field Cron parser with next 5 runs)
- **ID & Secret Generator** (UUID v4, ULID, NanoID, Hex tokens & high-entropy passwords)
- **Dev Scratchpad** (multi-note local Markdown scratchpad with safe preview & `.md` export)
- **Right-Click "Inspect in DevSide"**: Highlight any JSON, JWT, cURL, URL, Hex color, or Unix timestamp on a webpage to send it straight into the matching tool.

---

## Permissions Justification (Copy-Paste for Store Reviewers)

| Permission | Plain-English Justification |
|---|---|
| `sidePanel` *(Edge/Chrome)* | Opens DevSide inside the browser's native side panel when clicking the toolbar icon or right-click menu. |
| `storage` | Saves theme, active tool, picked colors, local scratchpad notes, API request history/collections, and recent tool inputs locally on the device. Zero data is transmitted externally. |
| `contextMenus` | Adds "Inspect selection in DevSide" and "Inspect page element with DevSide" to the right-click menu for sending highlighted JSON, JWTs, URLs, or cURL commands straight to the matching tool. |
| `activeTab` | Grants temporary one-time access to the current tab when triggering the right-click "Inspect page element with DevSide" context menu action. |
| `scripting` | Injects temporary, on-demand overlays or collectors into the active tab only when the user explicitly clicks Inspect Element, Screenshot Region/Full-Page, Lighthouse Audit, Layout Debugger, Meta Preview, or Storage Inspector. |
| `optional_host_permissions: <all_urls>` | Requested on demand **only** when the user explicitly activates an active-tab inspection/capture feature or unlocks cross-origin requests in the API Tester. Never requested at install time and never runs passively in the background. |

---

## Release & Publishing Steps (`v2.0.0`)

1. Run `npm run typecheck && npm run test && npm run build && npm run zip:all`.
2. **Microsoft Edge Add-ons (₹0):** Upload `release/devside-chromium-v2.0.0.zip` and `store-assets/icon300.png` at [Partner Center](https://partner.microsoft.com/dashboard/microsoftedge/).
3. **Firefox Add-ons AMO (₹0):** Upload `release/devside-firefox-v2.0.0.zip` + source archive `release/devside-source-v2.0.0.zip` at [AMO Developer Hub](https://addons.mozilla.org/developers/). Build instructions: Node 20+, `npm ci && npm run build` → `dist/firefox/`.
4. **GitHub Releases (₹0):**
   ```bash
   git tag v2.0.0
   git push origin v2.0.0
   ```
   GitHub Actions automatically runs tests, builds both targets, and attaches all 3 `.zip` files to the release.
