# Privacy Policy for DevSide — Offline Side-Panel Dev Toolkit

**Last updated:** December 5, 2026

## Summary

**DevSide does not collect, transmit, sell, or share any personal data or browsing activity.** The extension runs 100% offline inside your browser with zero external network requests, zero analytics, and zero third-party services.

## What Data Is Stored Locally

To preserve your workspace when you reopen the side panel, DevSide stores the following preferences strictly on your device using your browser's local extension storage (`storage.local`):

- Your selected Light or Dark theme preference
- Your last active tool tab
- Your recent tool inputs (such as JSON, JWT, Regex, URL, or Diff text)
- Your last 12 picked color hex values

None of this data ever leaves your computer, and none of it is synced to cloud servers.

## Website Access (On-Demand Only)

DevSide does **not** read or monitor webpages in the background. Site access (`optional_host_permissions`) is requested **only** if and when you explicitly click:

- **Inspect Element** — temporarily highlights hovered elements on the active tab to read computed font styles, colors, and dimensions, then removes all overlay elements immediately upon clicking or pressing `Escape`.
- **Grab Tab URL** — reads the URL of your active tab to load it into the URL & Query Inspector.
- **Page Pixel Picker (Firefox)** — captures a temporary local screenshot of the visible tab so you can sample a pixel color; the image is discarded immediately after picking or pressing `Escape`.
- **Right-click "Inspect selection in DevSide"** — opens the side panel with the text you highlighted.

## Third-Party Services & Telemetry

This extension uses **zero** third-party APIs, cookies, trackers, crash reporters, or analytics SDKs.

## Data Retention and Deletion

All saved preferences remain strictly inside your browser's local extension storage until you clear individual tool inputs, clear extension data in your browser settings, or uninstall DevSide.

## Changes to This Policy

Any future updates to this privacy policy will be published in this repository with an updated date.

## Contact

For questions or privacy inquiries, please open an issue on GitHub:
https://github.com/omprasanna/DevToolkit/issues
