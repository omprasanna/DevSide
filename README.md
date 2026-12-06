# DevSide — Offline Side-Panel Dev Toolkit

A fast, **100% offline**, zero-telemetry browser extension (Manifest V3) built for **Microsoft Edge, Firefox, and Chrome/Brave/Arc** that lives right inside your browser's native Side Panel / Sidebar.

## Features (9 Offline Tools + Context Menu)

| Shortcut | Tool | Highlights |
|---|---|---|
| `Alt+1` | **JSON Formatter & Tree** | Format (2 / 4 spaces), minify, exact Line:Col syntax errors, searchable collapsible tree view |
| `Alt+2` | **JWT Decoder** | Offline Base64URL decode of Header/Payload/Signature, local `iat`/`nbf`/`exp` dates & live Valid/Expired badges |
| `Alt+3` | **Regex Tester** | `g/i/m/s/u` flag chips, live color-coded match highlights, capture groups, presets (Email, URL, IPv4, UUID, Hex, ISO Date) |
| `Alt+4` | **Color & Font Inspector** | Native `EyeDropper` (Edge/Chrome) + Page Pixel Magnifier fallback (Firefox), HEX/RGB/HSL, WCAG contrast, 12-color history, click-to-inspect page fonts & colors |
| `Alt+5` | **Encoders & Hashing** | Base64 (standard & URL-safe), URL encode/decode, HTML entities, offline Web Crypto SHA-1/256/384/512 |
| `Alt+6` | **Timestamp & Cron** | Live Unix epoch ticker, seconds/ms/ISO converter, 5-field Cron parser with next 5 local runs |
| `Alt+7` | **URL & Query Inspector** | Grab active tab URL or paste any URL, toggle/edit/add query params, copy rebuilt URL |
| `Alt+8` | **ID & Secret Generator** | Bulk CSPRNG UUID v4, ULID, NanoID, Hex tokens, and high-entropy passwords |
| `Alt+9` | **Text & JSON Diff** | Inline unified diff with `+`/`-` stats and optional canonical JSON key sorting |
| `Ctrl+K` | **Command Palette** | Fuzzy-jump to any tool, toggle Light/Dark theme, or jump to Inspect Mode |
| Right-Click | **Inspect in DevSide** | Highlight any JSON, JWT, URL, Hex color, or timestamp on a webpage → right-click → opens directly in the matching tool |

---

## Development & Build Commands

Requires **Node.js 20+**.

```bash
# Install dependencies
npm install

# Preview UI locally in browser (http://localhost:5173/sidepanel.html)
npm run dev

# Run Vitest unit test suite (all 10 utility modules)
npm run test

# Strict TypeScript type-checking
npm run typecheck

# Generate PNG icons + build both dist/chromium/ and dist/firefox/
npm run build

# Create store-ready .zip archives in release/ (Chromium, Firefox, and AMO Source)
npm run zip:all
```

---

## Loading Locally in Your Browser

### Chrome / Brave / Arc / Microsoft Edge (`dist/chromium/`)
1. Run `npm run build`.
2. Open `chrome://extensions` (or `edge://extensions`).
3. Enable **Developer mode**.
4. Click **Load unpacked** and select the `dist/chromium` folder.
5. Click the **DevSide** toolbar icon to open the native Side Panel.

### Firefox (`dist/firefox/`)
1. Run `npm run build`.
2. Open `about:debugging#/runtime/this-firefox`.
3. Click **Load Temporary Add-on…** and select `dist/firefox/manifest.json`.
4. Click the **DevSide** toolbar icon to toggle the Firefox Sidebar.

---

## Privacy & License

- **Privacy:** 100% offline, zero analytics, zero network calls. See [PRIVACY.md](./PRIVACY.md).
- **Publishing Guide (₹0 on Edge Add-ons, Firefox AMO & GitHub):** See [STORE_LISTING.md](./STORE_LISTING.md).
- **License:** [MIT](./LICENSE).
