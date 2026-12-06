# DevSide — Free Store Listing & Submission Guide (₹0 Stack)

> Single source of truth for publishing **DevSide — Offline Side-Panel Dev Toolkit** for free on **Microsoft Edge Add-ons**, **Firefox Add-ons (AMO)**, and **GitHub Releases** (plus optional Chrome Web Store metadata if needed later).

- **Extension Name:** DevSide — Offline Side-Panel Dev Toolkit
- **Version:** `1.0.0`
- **Category:** Developer Tools
- **Cost:** ₹0 (Microsoft Edge Partner Center = Free, Firefox AMO = Free, GitHub Releases = Free)
- **Privacy Policy URL:** `https://github.com/omprasanna/DevToolkit/blob/main/PRIVACY.md`
- **Homepage / Support URL:** `https://github.com/omprasanna/DevToolkit`
- **Firefox Gecko ID:** `devside@omprasanna.github.io`

---

## Store Copy (Ready to Paste)

### Short Description (≤ 132 characters)
Format JSON, decode JWTs, test regex, inspect page fonts & colors, hash, parse cron & diff text — 100% offline in your side panel.

### Full Description
DevSide puts 9 essential developer utilities right inside your browser's native side panel so you never have to paste tokens, payloads, or secrets into random websites again. Everything runs 100% offline on your device with zero tracking and zero external requests.

**Included Offline Tools:**
- **JSON Formatter & Tree Viewer:** Pretty-print (2 or 4 spaces), minify, validate with exact line/column error locations, and explore nested data in a searchable collapsible tree.
- **JWT Decoder:** Inspect Base64URL headers, payloads, and signatures offline with automatic local date formatting and live Valid/Expired badges for `iat`, `nbf`, and `exp` claims.
- **Regex Tester:** Test patterns with toggleable `g/i/m/s/u` flags, live color-coded match highlights, capture group breakdowns, and built-in presets for Email, URL, IPv4, UUID, Hex Color, and ISO Date.
- **Color & Font Inspector:** Sample colors from your screen (or via the built-in Page Pixel Magnifier on Firefox), copy HEX/RGB/HSL values, check WCAG AA/AAA contrast against white and black, keep a 12-color history, and click any element on a webpage to inspect its computed font, colors, and dimensions.
- **Encoders & Hashing:** Encode/decode Base64 (standard & URL-safe), URL strings, and HTML entities, or compute offline SHA-1, SHA-256, SHA-384, and SHA-512 hashes.
- **Timestamp & Cron Helper:** Convert Unix seconds/milliseconds and ISO dates with a live epoch ticker, and explain 5-field cron expressions with the next 5 scheduled runs.
- **URL & Query Inspector:** Parse any URL (or grab your active tab's URL in one click) into editable query parameter rows and copy the rebuilt URL.
- **ID & Secret Generator:** Generate bulk UUID v4, ULID, NanoID, hex tokens, and high-entropy passwords offline.
- **Text & JSON Diff Checker:** Compare two snippets side-by-side in an inline unified diff, with optional JSON key sorting to ignore formatting noise.
- **Right-Click "Inspect in DevSide":** Highlight any JSON, JWT, URL, hex color, or timestamp on a webpage, right-click, and open it straight into the matching tool.

**Designed for Speed & Privacy:**
- Crisp Dark Mode (with Light Mode toggle) designed specifically for narrow side panels
- Keyboard shortcuts: `Alt+1`–`Alt+9` to switch tools and `Ctrl+K` for the command palette
- Remembers your active tab, theme, and recent inputs locally on your device
- Zero telemetry, zero accounts, zero external API calls

---

## Permissions Justification (Copy-Paste for Store Reviewers)

| Permission | Plain-English Justification |
|---|---|
| `sidePanel` *(Edge/Chrome)* | Opens DevSide inside the browser's native side panel when clicking the toolbar icon or right-click menu. |
| `storage` | Saves user preferences (theme, active tool, last 12 picked colors, and recent tool inputs) locally on the user's device. No data is synced or transmitted externally. |
| `contextMenus` | Adds "Inspect selection in DevSide" and "Inspect page element with DevSide" to the right-click menu so developers can send highlighted JSON, JWTs, or URLs directly into the panel. |
| `activeTab` | Grants temporary, one-time access to the active tab solely when the user triggers the right-click "Inspect page element with DevSide" menu item. |
| `scripting` | Injects the temporary highlight overlay script into the active tab only when the user explicitly clicks "Inspect Element" (or the Firefox Page Pixel Picker), and cleans up immediately on click or `Escape`. |
| `optional_host_permissions: <all_urls>` | Requested on demand **only** when the user clicks "Inspect Element", "Grab Tab URL", or the Firefox "Page Pixel Picker" from inside the side panel. Never requested at install time and never runs passively on any website. |

---

## Step-by-Step Free Publishing Checklists

### 1. Microsoft Edge Add-ons (₹0)
1. Run `npm run test && npm run build && npm run zip:all`.
2. Sign in to [Microsoft Partner Center — Edge Add-ons](https://partner.microsoft.com/dashboard/microsoftedge/) using a free Microsoft account (no registration fee).
3. Upload `release/devside-chromium-v1.0.0.zip`.
4. Upload `store-assets/icon300.png` (`300×300` store logo) and at least one `1280×800` (or `640×400`) screenshot of DevSide open in Edge's side panel.
5. Paste the Short Description, Full Description, Privacy Policy URL (`https://github.com/omprasanna/DevToolkit/blob/main/PRIVACY.md`), and Permissions Justifications above.
6. Submit for review (typically approved in 1–5 business days).

### 2. Firefox Add-ons — AMO (₹0)
1. Run `npm run test && npm run build && npm run zip:all`.
2. Sign in to [Firefox Add-on Developer Hub](https://addons.mozilla.org/developers/) (free Mozilla account).
3. Upload `release/devside-firefox-v1.0.0.zip`.
4. When AMO asks **"Does your add-on require source code submission?"**, select **Yes** (because the extension is bundled with Vite/TypeScript) and upload `release/devside-source-v1.0.0.zip`.
5. Include these exact **Reviewer Build Notes**:
   > Built with Node.js 20+ (tested on Node 24) and npm:
   > 1. `npm ci`
   > 2. `npm run build`
   > Output for Firefox is generated at `dist/firefox/`.
6. Paste the listing copy and Privacy Policy URL, confirm "No data collected" (matching `data_collection_permissions: { required: ["none"] }` in `manifest.json`), and submit.

### 3. GitHub Releases (₹0 — Chrome / Brave / Arc / Vivaldi)
1. Tag and push a release:
   ```bash
   git tag v1.0.0
   git push origin v1.0.0
   ```
2. GitHub Actions automatically runs tests, builds both targets, and attaches `devside-chromium-v1.0.0.zip`, `devside-firefox-v1.0.0.zip`, and `devside-source-v1.0.0.zip` to the GitHub Release!
