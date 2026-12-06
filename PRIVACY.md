# Privacy Policy for DevSide — Side-Panel Dev Workbench

**Last updated:** December 6, 2026

## Summary

**DevSide does not collect, track, sell, or share any personal data or browsing activity.** DevSide is local-first with zero telemetry, zero analytics, zero accounts, and zero developer-operated servers.

## What Data Is Stored Locally

To preserve your workspace across sessions, DevSide stores the following data strictly on your device inside browser-local storage (`storage.local` and extension-local `IndexedDB`):

- Theme preference (Dark/Light) and last active tool
- Recent tool inputs (JSON, JWT, Regex, URL, Diff, Encoders, Timestamps)
- Last 12 picked color hex values
- Local Dev Scratchpad notes
- API Tester request history (last 25) and user-saved API collections
- The latest captured screenshot blob (stored temporarily in extension-local IndexedDB to open in the local Annotator tab)

None of this data is ever synced to cloud servers or transmitted to DevSide's author.

## Network Requests (User-Initiated Only)

All 15 utility and inspection tools run 100% offline. The **API Tester** tool sends standard HTTP requests (`fetch`) **strictly when you click Send**, and only to the exact URL/endpoint you enter (for example, `http://localhost:3000` or your own API). DevSide never sends background pings, crash reports, or telemetry.

## Website Access (On-Demand Only)

DevSide does **not** monitor or read webpages passively in the background. Optional site access (`optional_host_permissions: <all_urls>`) is requested **only** when you explicitly click an active-page feature:

- **Inspect Element / Page Pixel Picker** — reads computed typography, colors, or samples a pixel color on the active tab and cleans up immediately on click or `Escape`.
- **Screenshot Studio** — captures the visible area, selected region, or scrolled full page of the active tab locally on your device.
- **Lighthouse Page Audit** — inspects DOM structure, accessibility, SEO tags, and browser performance metrics locally on the active tab.
- **Page Storage Inspector** — reads or updates `localStorage`, `sessionStorage`, and non-HttpOnly `document.cookie` on the active tab only when requested.
- **CSS Layout Debugger & Meta Preview** — draws temporary layout guides or reads `<meta>`/`og:*` tags on the active tab.
- **API Tester (Optional CORS Unlock)** — allows testing cross-origin APIs directly from the side panel when you grant site access.

## Data Retention and Deletion

All saved preferences, notes, and collections remain strictly on your device until you clear them inside DevSide, clear extension data in browser settings, or uninstall the extension.

## Changes to This Policy

Future updates to this privacy policy will be published in this repository with an updated date.

## Contact

For privacy questions or issues, please open an issue on GitHub:
https://github.com/omprasanna/DevToolkit/issues
