/**
 * Renders pixel-exact Firefox Add-ons (AMO) store assets into store-assets/firefox/:
 *   - icon-128x128.png                            (128 x 128)
 *   - screenshot-1-workbench-2400x1800.png        (2400 x 1800, 4:3 Hi-DPI)
 *   - screenshot-2-lighthouse-2400x1800.png       (2400 x 1800, 4:3 Hi-DPI)
 *   - screenshot-3-screenshot-studio-2400x1800.png (2400 x 1800, 4:3 Hi-DPI)
 *   - screenshot-4-api-tester-2400x1800.png       (2400 x 1800, 4:3 Hi-DPI)
 *   - screenshot-5-firefox-color-layout-2400x1800.png (2400 x 1800, 4:3 Hi-DPI)
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const ROOT = process.cwd();
const OUT_DIR = path.join(ROOT, 'store-assets', 'firefox');
fs.mkdirSync(OUT_DIR, { recursive: true });

function findBrowser() {
  const candidates = [
    path.join(process.env['ProgramFiles(x86)'] || '', 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
    path.join(process.env.ProgramFiles || '', 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
    path.join(process.env.ProgramFiles || '', 'Google', 'Chrome', 'Application', 'chrome.exe'),
    path.join(process.env['ProgramFiles(x86)'] || '', 'Google', 'Chrome', 'Application', 'chrome.exe'),
  ];
  for (const p of candidates) {
    if (p && fs.existsSync(p)) return p;
  }
  throw new Error('Could not find msedge.exe or chrome.exe for headless rendering.');
}

const BROWSER = findBrowser();

const BASE_CSS = `
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: 1200px;
    height: 900px;
    overflow: hidden;
    font-family: 'Segoe UI', -apple-system, BlinkMacSystemFont, Inter, system-ui, sans-serif;
    background: #020617;
    color: #f8fafc;
    -webkit-font-smoothing: antialiased;
  }
  .mono { font-family: 'Cascadia Code', Consolas, ui-monospace, SFMono-Regular, Menlo, monospace; }
  .grid-bg {
    background-color: #020617;
    background-image:
      radial-gradient(circle at 18% 20%, rgba(249, 115, 22, 0.16), transparent 42%),
      radial-gradient(circle at 82% 78%, rgba(6, 182, 212, 0.22), transparent 46%),
      linear-gradient(rgba(148, 163, 184, 0.06) 1px, transparent 1px),
      linear-gradient(90deg, rgba(148, 163, 184, 0.06) 1px, transparent 1px);
    background-size: 100% 100%, 100% 100%, 36px 36px, 36px 36px;
  }
  .brand-mark {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    background: linear-gradient(135deg, #06b6d4, #4f46e5);
    color: #ffffff;
    font-weight: 800;
    box-shadow: 0 8px 24px rgba(6, 182, 212, 0.35);
  }
  .pill {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    border-radius: 999px;
    padding: 5px 12px;
    font-size: 12px;
    font-weight: 600;
    border: 1px solid rgba(56, 189, 248, 0.35);
    background: rgba(15, 23, 42, 0.88);
    color: #7dd3fc;
  }
  .browser-frame {
    width: 1120px;
    height: 820px;
    border-radius: 16px;
    border: 1px solid rgba(148, 163, 184, 0.24);
    overflow: hidden;
    background: #0f172a;
    box-shadow: 0 32px 84px rgba(0, 0, 0, 0.68);
    display: flex;
    flex-direction: column;
  }
  .browser-top {
    height: 42px;
    background: #0b1120;
    border-bottom: 1px solid #1e293b;
    display: flex;
    align-items: center;
    padding: 0 16px;
    gap: 12px;
  }
  .dots { display: flex; gap: 6px; }
  .dot { width: 10px; height: 10px; border-radius: 50%; }
  .addr {
    flex: 1;
    max-width: 560px;
    height: 26px;
    background: #1e293b;
    border-radius: 8px;
    padding: 0 12px;
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 11.5px;
    color: #cbd5e1;
  }
  .browser-main {
    flex: 1;
    display: flex;
    overflow: hidden;
  }
  /* Firefox Sidebar sits natively on the left */
  .sidebar {
    width: 376px;
    height: 100%;
    background: #020617;
    border-right: 1px solid #1e293b;
    display: flex;
    flex-direction: column;
    overflow: hidden;
  }
  .fx-sb-chrome {
    padding: 8px 12px;
    background: #0b1120;
    border-bottom: 1px solid #1e293b;
    display: flex;
    align-items: center;
    justify-content: space-between;
    font-size: 11px;
    color: #cbd5e1;
    font-weight: 600;
  }
  .sp-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 11px 14px;
    background: #0f172a;
    border-bottom: 1px solid #1e293b;
  }
  .sp-nav {
    padding: 8px 10px;
    background: rgba(15, 23, 42, 0.85);
    border-bottom: 1px solid #1e293b;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .sp-cats {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 4px;
    background: #020617;
    padding: 3px;
    border-radius: 8px;
  }
  .sp-cat {
    text-align: center;
    padding: 5px 0;
    border-radius: 6px;
    font-size: 11px;
    font-weight: 600;
    color: #94a3b8;
  }
  .sp-cat.active {
    background: #1e293b;
    color: #67e8f9;
  }
  .sp-tools {
    display: grid;
    gap: 4px;
  }
  .sp-tool {
    text-align: center;
    padding: 6px 4px;
    border-radius: 6px;
    font-size: 11px;
    font-weight: 600;
    color: #94a3b8;
  }
  .sp-tool.active {
    background: rgba(6, 182, 212, 0.2);
    color: #67e8f9;
    box-shadow: inset 0 0 0 1px rgba(6, 182, 212, 0.45);
  }
  .sp-body {
    flex: 1;
    padding: 12px;
    display: flex;
    flex-direction: column;
    gap: 10px;
    overflow: hidden;
  }
  .sp-footer {
    padding: 7px 12px;
    background: #0f172a;
    border-top: 1px solid #1e293b;
    display: flex;
    justify-content: space-between;
    font-size: 10px;
    color: #94a3b8;
  }
  .card {
    background: #0f172a;
    border: 1px solid #1e293b;
    border-radius: 10px;
    padding: 10px 12px;
  }
  .webpage {
    flex: 1;
    padding: 36px 38px;
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 18px;
    position: relative;
    overflow: hidden;
  }
`;

function firefoxSidebarShell({ activeCat, tools, activeTool, subtitle, bodyHtml }) {
  const cats = ['Data', 'Web', 'Inspect', 'Utils'];
  return `
    <div class="sidebar">
      <div class="fx-sb-chrome">
        <span>▾ DevSide Sidebar</span>
        <span style="color:#64748b;font-size:12px;">✕</span>
      </div>
      <div class="sp-header">
        <div style="display:flex;align-items:center;gap:9px;">
          <div class="brand-mark mono" style="width:28px;height:28px;border-radius:7px;font-size:12px;">&gt;_</div>
          <div>
            <div style="font-size:13px;font-weight:700;">DevSide <span class="mono" style="font-size:10px;color:#38bdf8;font-weight:600;">v2.5</span></div>
            <div style="font-size:10px;color:#94a3b8;">${subtitle}</div>
          </div>
        </div>
        <div style="display:flex;gap:6px;align-items:center;">
          <span class="mono" style="font-size:10px;padding:3px 7px;border-radius:6px;background:#1e293b;border:1px solid #334155;color:#cbd5e1;">Ctrl+K</span>
          <span style="width:24px;height:24px;border-radius:6px;background:#1e293b;border:1px solid #334155;display:inline-flex;align-items:center;justify-content:center;font-size:11px;">☀</span>
        </div>
      </div>
      <div class="sp-nav">
        <div class="sp-cats">
          ${cats.map((c) => `<div class="sp-cat ${c === activeCat ? 'active' : ''}">${c}</div>`).join('')}
        </div>
        <div class="sp-tools" style="grid-template-columns:repeat(${tools.length},1fr);">
          ${tools.map((t) => `<div class="sp-tool ${t === activeTool ? 'active' : ''}">${t}</div>`).join('')}
        </div>
      </div>
      <div class="sp-body">${bodyHtml}</div>
      <div class="sp-footer">
        <span style="color:#34d399;">● Local-First · Zero Telemetry</span>
        <span class="mono">Ctrl+K · Alt+1–9</span>
      </div>
    </div>
  `;
}

function browserHeader(urlText) {
  return `
    <div class="browser-top">
      <div class="dots"><div class="dot" style="background:#ef4444;"></div><div class="dot" style="background:#f59e0b;"></div><div class="dot" style="background:#10b981;"></div></div>
      <div class="addr mono"><span style="color:#34d399;">🔒</span><span>${urlText}</span></div>
      <div style="margin-left:auto;display:flex;align-items:center;gap:8px;">
        <span style="font-size:10.5px;padding:3px 8px;border-radius:999px;background:rgba(249,115,22,0.16);border:1px solid rgba(249,115,22,0.45);color:#fdba74;font-weight:700;">Firefox MV3 Sidebar</span>
        <div class="brand-mark mono" style="width:22px;height:22px;border-radius:5px;font-size:10px;">&gt;_</div>
      </div>
    </div>
  `;
}

function wrapDoc(body) {
  return `<!doctype html>
<html>
<head><meta charset="utf-8" /><style>${BASE_CSS}</style></head>
<body>${body}</body>
</html>`;
}

// 1. Workbench & JSON Tree
const shot1 = wrapDoc(`
  <div class="grid-bg" style="width:1200px;height:900px;display:flex;align-items:center;justify-content:center;">
    <div class="browser-frame">
      ${browserHeader('https://docs.api.dev/v2/responses')}
      <div class="browser-main">
        ${firefoxSidebarShell({
          activeCat: 'Data',
          tools: ['JSON', 'JWT', 'Regex', 'Diff'],
          activeTool: 'JSON',
          subtitle: 'JSON Formatter & Tree',
          bodyHtml: `
            <div style="display:flex;gap:6px;flex-wrap:wrap;">
              <span style="padding:5px 10px;border-radius:6px;background:#0891b2;color:#fff;font-size:11px;font-weight:600;">Format 2</span>
              <span style="padding:5px 10px;border-radius:6px;background:#1e293b;border:1px solid #334155;font-size:11px;">Format 4</span>
              <span style="padding:5px 10px;border-radius:6px;background:#1e293b;border:1px solid #334155;font-size:11px;">Minify</span>
              <span style="padding:5px 10px;border-radius:6px;background:#1e293b;border:1px solid #334155;font-size:11px;">Copy</span>
            </div>
            <div style="display:flex;justify-content:space-between;align-items:center;">
              <div style="display:inline-flex;background:#0f172a;border:1px solid #334155;border-radius:6px;padding:2px;font-size:11px;">
                <span style="padding:3px 9px;color:#94a3b8;">Raw</span>
                <span style="padding:3px 9px;background:#1e293b;color:#67e8f9;border-radius:4px;font-weight:600;">Tree</span>
              </div>
              <span style="font-size:11px;padding:3px 9px;border-radius:999px;background:rgba(16,185,129,0.16);color:#6ee7b7;font-weight:600;">✓ Valid JSON</span>
            </div>
            <div style="padding:7px 10px;border-radius:8px;background:#0f172a;border:1px solid #334155;font-size:11px;color:#94a3b8;">🔍 Filter keys or values…</div>
            <div class="card mono" style="flex:1;font-size:11.5px;line-height:1.75;color:#e2e8f0;">
              <div>▾ <span style="color:#94a3b8;">{6}</span></div>
              <div style="padding-left:14px;border-left:1px solid #334155;">
                <div><span style="color:#67e8f9;">name:</span> <span style="color:#6ee7b7;">"DevSide"</span></div>
                <div><span style="color:#67e8f9;">version:</span> <span style="color:#6ee7b7;">"2.5.0"</span></div>
                <div><span style="color:#67e8f9;">telemetry:</span> <span style="color:#f43f5e;font-style:italic;">null</span></div>
                <div><span style="color:#67e8f9;">sidebarNative:</span> <span style="color:#d8b4fe;">true</span></div>
                <div>▾ <span style="color:#67e8f9;">tools:</span> <span style="color:#94a3b8;">{4}</span></div>
                <div style="padding-left:14px;border-left:1px solid #334155;">
                  <div><span style="color:#67e8f9;">data:</span> <span style="color:#6ee7b7;">"JSON · JWT · Regex · Diff"</span></div>
                  <div><span style="color:#67e8f9;">web:</span> <span style="color:#6ee7b7;">"API · Storage · URL"</span></div>
                  <div><span style="color:#67e8f9;">inspect:</span> <span style="color:#6ee7b7;">"Color · Shot · Audit · Layout"</span></div>
                  <div><span style="color:#67e8f9;">utils:</span> <span style="color:#6ee7b7;">"Encode · Cron · IDs · Notes"</span></div>
                </div>
              </div>
            </div>
          `,
        })}
        <div class="webpage grid-bg">
          <span class="pill" style="width:fit-content;">16 TOOLS IN YOUR FIREFOX SIDEBAR · ZERO TELEMETRY</span>
          <h2 style="font-size:40px;font-weight:800;line-height:1.12;letter-spacing:-0.02em;">
            Stop pasting tokens &amp; JSON<br/>into <span style="color:#38bdf8;">random websites.</span>
          </h2>
          <p style="font-size:15.5px;color:#cbd5e1;max-width:540px;line-height:1.55;">
            DevSide sits cleanly inside Firefox's native Sidebar with 16 local-first developer utilities—JSON Tree, JWT Decoder, ReDoS-safe Regex Tester, Lighthouse Audit, Screenshot Annotator, and API Tester.
          </p>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;max-width:540px;margin-top:6px;">
            <div class="card">
              <div style="font-size:12.5px;font-weight:700;color:#38bdf8;">Categorized 2-Row Nav</div>
              <div style="font-size:11px;color:#94a3b8;margin-top:4px;">Data · Web · Inspect · Utils — built for narrow sidebars with zero overflow.</div>
            </div>
            <div class="card">
              <div style="font-size:12.5px;font-weight:700;color:#a78bfa;">Instant Ctrl+K Palette</div>
              <div style="font-size:11px;color:#94a3b8;margin-top:4px;">Fuzzy-jump to any of 16 tools or trigger screenshots, audits &amp; inspection.</div>
            </div>
            <div class="card">
              <div style="font-size:12.5px;font-weight:700;color:#34d399;">Right-Click Context Menu</div>
              <div style="font-size:11px;color:#94a3b8;margin-top:4px;">Highlight any JSON, JWT, cURL, or URL → "Inspect selection in DevSide".</div>
            </div>
            <div class="card">
              <div style="font-size:12.5px;font-weight:700;color:#fbbf24;">On-Demand Privacy</div>
              <div style="font-size:11px;color:#94a3b8;margin-top:4px;">Optional site access requested only when you inspect or capture a page.</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
`);

// 2. Lighthouse Page Audit
const shot2 = wrapDoc(`
  <div class="grid-bg" style="width:1200px;height:900px;display:flex;align-items:center;justify-content:center;">
    <div class="browser-frame">
      ${browserHeader('https://app.example.com/landing')}
      <div class="browser-main">
        ${firefoxSidebarShell({
          activeCat: 'Inspect',
          tools: ['Color', 'Shot', 'Audit', 'Layout', 'Meta'],
          activeTool: 'Audit',
          subtitle: 'Lighthouse Page Audit',
          bodyHtml: `
            <div style="padding:9px;border-radius:10px;background:#0891b2;text-align:center;font-size:12px;font-weight:700;">⚡ Re-Run Lighthouse Audit</div>
            <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:6px;">
              ${[
                ['96', 'Perf', '#10b981'],
                ['82', 'A11y', '#f59e0b'],
                ['100', 'Best', '#10b981'],
                ['94', 'SEO', '#10b981'],
              ]
                .map(
                  ([s, l, c]) => `
                <div class="card" style="padding:8px 4px;text-align:center;">
                  <div class="mono" style="width:42px;height:42px;margin:0 auto;border-radius:50%;border:3.5px solid ${c};display:flex;align-items:center;justify-content:center;font-size:13px;font-weight:800;color:${c};">${s}</div>
                  <div style="font-size:10px;color:#cbd5e1;margin-top:5px;font-weight:600;">${l}</div>
                </div>`,
                )
                .join('')}
            </div>
            <div class="card mono" style="display:grid;grid-template-columns:repeat(3,1fr);text-align:center;font-size:10.5px;">
              <div><div style="color:#64748b;font-size:9px;">TTFB</div><div style="font-weight:700;">142ms</div></div>
              <div><div style="color:#64748b;font-size:9px;">FCP / LCP</div><div style="font-weight:700;">620/1180ms</div></div>
              <div><div style="color:#64748b;font-size:9px;">CLS · Size</div><div style="font-weight:700;">0.01 · 312KB</div></div>
            </div>
            <div style="display:flex;gap:6px;">
              <span style="padding:4px 9px;border-radius:6px;background:#1e293b;border:1px solid #334155;font-size:10.5px;font-weight:600;">Copy MD</span>
              <span style="padding:4px 9px;border-radius:6px;background:#1e293b;border:1px solid #334155;font-size:10.5px;font-weight:600;">↓ JSON</span>
              <span style="padding:4px 9px;border-radius:6px;background:#1e293b;border:1px solid #334155;font-size:10.5px;font-weight:600;">↓ HTML Report</span>
            </div>
            <div class="card" style="display:flex;flex-direction:column;gap:6px;">
              <div style="display:flex;justify-content:space-between;font-size:11.5px;font-weight:700;">
                <span style="color:#fb7185;">✖ WCAG Text Color Contrast (AA)</span>
                <span class="mono" style="color:#94a3b8;">45</span>
              </div>
              <div style="font-size:10.5px;color:#cbd5e1;">1 text element below 4.5:1 AA contrast ratio</div>
              <div><span class="mono" style="font-size:10px;padding:2px 7px;border-radius:4px;background:rgba(244,63,94,0.16);color:#fda4af;">⌖ p.muted</span></div>
            </div>
            <div class="card" style="display:flex;justify-content:space-between;align-items:center;font-size:11.5px;">
              <span style="color:#34d399;font-weight:600;">✓ Largest Contentful Paint (LCP)</span>
              <span class="mono" style="color:#94a3b8;">100</span>
            </div>
            <div class="card" style="display:flex;justify-content:space-between;align-items:center;font-size:11.5px;">
              <span style="color:#34d399;font-weight:600;">✓ HTTPS &amp; Zero Mixed Content</span>
              <span class="mono" style="color:#94a3b8;">100</span>
            </div>
          `,
        })}
        <div class="webpage" style="background:linear-gradient(160deg,#0b1120,#0f172a);">
          <span class="pill" style="width:fit-content;border-color:rgba(16,185,129,0.45);color:#6ee7b7;">LIGHTHOUSE-STYLE PAGE AUDIT FOR FIREFOX</span>
          <h2 style="font-size:38px;font-weight:800;line-height:1.15;">
            4-Category Page Audits.<br/><span style="color:#34d399;">Live Element Highlighting.</span>
          </h2>
          <p style="font-size:15.5px;color:#cbd5e1;max-width:540px;line-height:1.55;">
            Score Performance (TTFB, FCP, LCP, CLS, DOM size), Accessibility (WCAG AA contrast, alt text, labels), Best Practices, and SEO directly inside Firefox—and export Markdown, JSON, or HTML reports.
          </p>
          <div style="margin-top:10px;padding:22px;border-radius:12px;background:#1e293b;border:1px solid #334155;max-width:540px;position:relative;">
            <div style="font-size:16px;font-weight:700;color:#f8fafc;">Sample Product Hero Card</div>
            <div style="margin-top:10px;padding:8px 10px;border-radius:6px;border:3px solid #f43f5e;background:rgba(244,63,94,0.16);box-shadow:0 0 0 5px rgba(244,63,94,0.22);display:inline-block;">
              <span style="font-size:13px;color:#94a3b8;">Low-contrast caption text highlighted live on page</span>
            </div>
            <div class="mono" style="position:absolute;right:14px;top:14px;font-size:10px;padding:3px 8px;border-radius:4px;background:#f43f5e;color:#fff;font-weight:700;">p.muted · 2.4:1 Fail</div>
          </div>
        </div>
      </div>
    </div>
  </div>
`);

// 3. Screenshot Studio + Full-Tab Annotator & Redact
const shot3 = wrapDoc(`
  <div class="grid-bg" style="width:1200px;height:900px;display:flex;align-items:center;justify-content:center;">
    <div class="browser-frame">
      ${browserHeader('moz-extension://devside/editor.html — Screenshot Annotator & Redact')}
      <div class="browser-main">
        ${firefoxSidebarShell({
          activeCat: 'Inspect',
          tools: ['Color', 'Shot', 'Audit', 'Layout', 'Meta'],
          activeTool: 'Shot',
          subtitle: 'Screenshot Studio',
          bodyHtml: `
            <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:6px;text-align:center;">
              <div class="card" style="padding:10px 6px;"><div style="font-size:15px;">📷</div><div style="font-size:11px;font-weight:700;margin-top:3px;">Visible</div></div>
              <div style="padding:10px 6px;border-radius:10px;background:#0891b2;color:#fff;"><div style="font-size:15px;">⛶</div><div style="font-size:11px;font-weight:700;margin-top:3px;">Full Page</div></div>
              <div class="card" style="padding:10px 6px;"><div style="font-size:15px;">✂</div><div style="font-size:11px;font-weight:700;margin-top:3px;">Region</div></div>
            </div>
            <div class="card" style="display:flex;flex-direction:column;gap:8px;flex:1;">
              <div style="display:flex;justify-content:space-between;font-size:11px;">
                <span style="font-weight:700;">1440 × 3820px</span>
                <span class="mono" style="color:#94a3b8;">642.4 KB</span>
              </div>
              <div style="flex:1;border-radius:8px;background:linear-gradient(180deg,#1e293b,#0b1120);border:1px solid #334155;padding:12px;display:flex;flex-direction:column;gap:8px;">
                <div style="height:18px;width:65%;border-radius:4px;background:#334155;"></div>
                <div style="height:64px;border-radius:6px;background:rgba(6,182,212,0.16);border:1px solid rgba(6,182,212,0.35);"></div>
                <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;flex:1;">
                  <div style="border-radius:6px;background:#1e293b;"></div>
                  <div style="border-radius:6px;background:#1e293b;"></div>
                </div>
              </div>
              <div style="padding:9px;border-radius:8px;background:#4f46e5;text-align:center;font-size:11.5px;font-weight:700;">✎ Annotate, Blur / Redact &amp; Crop</div>
              <div style="display:flex;gap:6px;">
                <span style="flex:1;padding:7px;border-radius:7px;background:#1e293b;border:1px solid #334155;text-align:center;font-size:11px;font-weight:600;">Copy PNG</span>
                <span style="padding:7px 10px;border-radius:7px;background:#1e293b;border:1px solid #334155;font-size:11px;" class="mono">PNG</span>
                <span style="padding:7px 12px;border-radius:7px;background:#0891b2;font-size:11px;font-weight:700;">↓ Save</span>
              </div>
            </div>
          `,
        })}
        <div class="webpage" style="padding:24px 26px;justify-content:flex-start;gap:16px;background:#020617;">
          <div style="display:flex;align-items:center;justify-content:space-between;padding:9px 12px;border-radius:10px;background:#0f172a;border:1px solid #1e293b;">
            <div style="display:flex;gap:6px;font-size:11px;font-weight:600;">
              <span style="padding:5px 9px;border-radius:6px;background:#0891b2;color:#fff;">↗ Arrow</span>
              <span style="padding:5px 9px;border-radius:6px;background:#1e293b;color:#cbd5e1;">□ Box</span>
              <span style="padding:5px 9px;border-radius:6px;background:#4f46e5;color:#fff;">▦ Blur / Redact</span>
              <span style="padding:5px 9px;border-radius:6px;background:#1e293b;color:#cbd5e1;">T Text</span>
              <span style="padding:5px 9px;border-radius:6px;background:#1e293b;color:#cbd5e1;">✂ Crop</span>
            </div>
            <div style="display:flex;gap:6px;font-size:11px;font-weight:600;">
              <span style="padding:5px 9px;border-radius:6px;background:#1e293b;">Copy PNG</span>
              <span style="padding:5px 9px;border-radius:6px;background:#0891b2;">↓ PNG / WebP</span>
            </div>
          </div>

          <div style="flex:1;border-radius:12px;border:1px solid #334155;background:#0f172a;padding:26px;position:relative;display:flex;flex-direction:column;gap:16px;">
            <div style="font-size:20px;font-weight:800;">Account API Settings</div>
            <div style="display:flex;align-items:center;gap:12px;">
              <span style="font-size:12.5px;color:#94a3b8;width:115px;">Production Key:</span>
              <div style="width:230px;height:30px;border-radius:4px;border:2px dashed #818cf8;background:repeating-conic-gradient(#334155 0% 25%, #1e293b 0% 50%) 0 0 / 12px 12px;position:relative;">
                <span class="mono" style="position:absolute;right:-118px;top:5px;font-size:10px;background:#4f46e5;color:#fff;padding:2px 7px;border-radius:4px;">Pixel-Redacted!</span>
              </div>
            </div>
            <div style="display:flex;align-items:center;gap:12px;">
              <span style="font-size:12.5px;color:#94a3b8;width:115px;">Webhook URL:</span>
              <div class="mono" style="padding:7px 11px;border-radius:6px;background:#020617;border:2px solid #f43f5e;font-size:12px;color:#e2e8f0;">https://api.myapp.dev/hooks/deploy</div>
            </div>
            <svg width="260" height="95" style="position:absolute;left:280px;top:155px;pointer-events:none;">
              <defs>
                <marker id="ah" markerWidth="10" markerHeight="10" refX="8" refY="3" orient="auto">
                  <path d="M0,0 L0,6 L9,3 z" fill="#f43f5e" />
                </marker>
              </defs>
              <line x1="150" y1="68" x2="25" y2="18" stroke="#f43f5e" stroke-width="4" stroke-linecap="round" marker-end="url(#ah)" />
            </svg>
            <div style="position:absolute;left:415px;top:215px;background:#020617;border:1px solid #f43f5e;color:#fda4af;padding:6px 11px;border-radius:6px;font-size:12px;font-weight:700;">
              Check retry header here!
            </div>

            <div style="margin-top:auto;padding-top:16px;border-top:1px solid #1e293b;display:flex;justify-content:space-between;align-items:center;">
              <span style="font-size:13px;font-weight:700;color:#38bdf8;">Full-Page Scroll-Stitch + Irreversible Mosaic Redaction</span>
              <span class="mono" style="font-size:11px;color:#94a3b8;">1440 × 3820px · PNG / WebP</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
`);

// 4. Pro-Lite API Tester & Storage Inspector
const shot4 = wrapDoc(`
  <div class="grid-bg" style="width:1200px;height:900px;display:flex;align-items:center;justify-content:center;">
    <div class="browser-frame">
      ${browserHeader('http://localhost:3000/dashboard')}
      <div class="browser-main">
        ${firefoxSidebarShell({
          activeCat: 'Web',
          tools: ['API', 'Storage', 'URL'],
          activeTool: 'API',
          subtitle: 'API Tester',
          bodyHtml: `
            <div style="display:flex;gap:5px;">
              <span class="mono" style="padding:6px 8px;border-radius:7px;background:#0f172a;border:1px solid #334155;color:#38bdf8;font-size:11px;font-weight:800;">POST</span>
              <span class="mono" style="flex:1;padding:6px 8px;border-radius:7px;background:#0f172a;border:1px solid #334155;font-size:11px;color:#e2e8f0;overflow:hidden;white-space:nowrap;">https://api.example.com/v2/items</span>
              <span style="padding:6px 10px;border-radius:7px;background:#0891b2;font-size:11px;font-weight:700;">Send</span>
            </div>
            <div style="display:flex;gap:6px;">
              <span style="padding:4px 9px;border-radius:6px;background:#1e293b;border:1px solid #334155;font-size:10.5px;">&gt;_ Import cURL</span>
              <span style="padding:4px 9px;border-radius:6px;background:#1e293b;border:1px solid #334155;font-size:10.5px;">★ Save</span>
            </div>
            <div style="display:grid;grid-template-columns:repeat(5,1fr);gap:3px;background:#0f172a;border:1px solid #334155;border-radius:7px;padding:2px;text-align:center;font-size:10.5px;font-weight:600;color:#94a3b8;">
              <span>Params</span><span>Headers</span><span style="background:#1e293b;color:#67e8f9;border-radius:5px;padding:3px 0;">Auth</span><span>Body</span><span>Saved</span>
            </div>
            <div class="card" style="display:flex;flex-direction:column;gap:6px;">
              <div style="font-size:10.5px;color:#94a3b8;">Bearer Token</div>
              <div class="mono" style="font-size:10.5px;padding:6px 8px;border-radius:6px;background:#020617;border:1px solid #334155;color:#cbd5e1;overflow:hidden;white-space:nowrap;">eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...</div>
              <span style="width:fit-content;padding:3px 8px;border-radius:5px;background:rgba(6,182,212,0.16);border:1px solid rgba(6,182,212,0.4);color:#67e8f9;font-size:10px;font-weight:600;">🔑 Decode in JWT Tool</span>
            </div>
            <div class="card" style="flex:1;display:flex;flex-direction:column;gap:8px;">
              <div style="display:flex;justify-content:space-between;align-items:center;">
                <div class="mono" style="display:flex;gap:8px;font-size:10.5px;align-items:center;">
                  <span style="padding:2px 7px;border-radius:4px;background:rgba(16,185,129,0.2);color:#6ee7b7;font-weight:700;">201 Created</span>
                  <span style="color:#94a3b8;">84 ms · 1.2 KB</span>
                </div>
                <span style="font-size:10px;color:#67e8f9;font-weight:600;">{ } JSON Tool</span>
              </div>
              <div class="mono" style="flex:1;padding:10px;border-radius:7px;background:#020617;border:1px solid #1e293b;font-size:11px;line-height:1.6;color:#e2e8f0;">
                {<br/>
                &nbsp;&nbsp;<span style="color:#67e8f9;">"id"</span>: <span style="color:#6ee7b7;">"01JF9X4K2P8M"</span>,<br/>
                &nbsp;&nbsp;<span style="color:#67e8f9;">"status"</span>: <span style="color:#6ee7b7;">"deployed"</span>,<br/>
                &nbsp;&nbsp;<span style="color:#67e8f9;">"latencyMs"</span>: <span style="color:#fcd34d;">84</span><br/>
                }
              </div>
            </div>
          `,
        })}
        <div class="webpage grid-bg">
          <span class="pill" style="width:fit-content;border-color:rgba(168,85,247,0.45);color:#d8b4fe;">API TESTER + PAGE STORAGE INSPECTOR</span>
          <h2 style="font-size:38px;font-weight:800;line-height:1.15;">
            Test REST APIs &amp; Inspect<br/><span style="color:#c084fc;">Storage Right Inside Firefox.</span>
          </h2>
          <p style="font-size:15.5px;color:#cbd5e1;max-width:540px;line-height:1.55;">
            Import cURL commands, send GET/POST/PUT/PATCH/DELETE requests with Bearer/Basic/API Key auth, save local request collections, and edit active-tab localStorage, sessionStorage &amp; cookies.
          </p>
          <div style="display:flex;flex-direction:column;gap:12px;max-width:530px;margin-top:6px;">
            <div class="card mono" style="font-size:11.5px;line-height:1.55;color:#cbd5e1;">
              <span style="color:#38bdf8;">$</span> curl -X POST 'https://api.example.com/v2/items' \<br/>
              &nbsp;&nbsp;-H 'Authorization: Bearer eyJhbGci...' \<br/>
              &nbsp;&nbsp;--data-raw '{"env":"staging","dryRun":true}'
            </div>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;">
              <div class="card">
                <div style="font-size:12px;font-weight:700;color:#38bdf8;">1-Click Cross-Tool Handoff</div>
                <div style="font-size:11px;color:#94a3b8;margin-top:4px;">Decode Bearer tokens in JWT Tool or open JSON responses in JSON Tree.</div>
              </div>
              <div class="card">
                <div style="font-size:12px;font-weight:700;color:#34d399;">Page Storage &amp; Cookies</div>
                <div style="font-size:11px;color:#94a3b8;margin-top:4px;">View, filter, edit, export &amp; clear localStorage, sessionStorage &amp; cookies.</div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
`);

// 5. Firefox Page Pixel Magnifier Loupe + Color/Font Inspector + CSS Layout & Spacing Ruler
const shot5 = wrapDoc(`
  <div class="grid-bg" style="width:1200px;height:900px;display:flex;align-items:center;justify-content:center;">
    <div class="browser-frame">
      ${browserHeader('https://design.devside.dev/components')}
      <div class="browser-main">
        ${firefoxSidebarShell({
          activeCat: 'Inspect',
          tools: ['Color', 'Shot', 'Audit', 'Layout', 'Meta'],
          activeTool: 'Color',
          subtitle: 'Color & Font Inspector',
          bodyHtml: `
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;text-align:center;">
              <div style="padding:8px;border-radius:8px;background:#0891b2;font-size:11.5px;font-weight:700;">🔍 Page Pixel Picker</div>
              <div style="padding:8px;border-radius:8px;background:#1e293b;border:1px solid #334155;font-size:11.5px;font-weight:700;">⌖ Inspect Element</div>
            </div>
            <div class="card" style="display:flex;flex-direction:column;gap:8px;">
              <div style="display:flex;align-items:center;gap:10px;">
                <div style="width:44px;height:44px;border-radius:9px;background:#0ea5e9;border:1px solid #38bdf8;"></div>
                <div style="flex:1;">
                  <div class="mono" style="font-size:14px;font-weight:800;">#0EA5E9</div>
                  <div class="mono" style="font-size:10px;color:#94a3b8;">rgb(14, 165, 233) · hsl(199, 89%, 48%)</div>
                </div>
              </div>
              <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;">
                <div style="padding:7px;border-radius:7px;background:#020617;border:1px solid #1e293b;">
                  <div style="display:flex;justify-content:space-between;font-size:10px;"><span style="color:#94a3b8;">vs White</span><span style="color:#fcd34d;font-weight:700;">AA Large</span></div>
                  <div class="mono" style="font-size:12px;font-weight:700;margin-top:3px;">3.04:1</div>
                </div>
                <div style="padding:7px;border-radius:7px;background:#020617;border:1px solid #1e293b;">
                  <div style="display:flex;justify-content:space-between;font-size:10px;"><span style="color:#94a3b8;">vs Black</span><span style="color:#6ee7b7;font-weight:700;">AAA</span></div>
                  <div class="mono" style="font-size:12px;font-weight:700;margin-top:3px;">7.41:1</div>
                </div>
              </div>
            </div>
            <div class="card">
              <div style="font-size:10.5px;font-weight:700;color:#94a3b8;margin-bottom:6px;">Recent Colors (6/12)</div>
              <div style="display:grid;grid-template-columns:repeat(6,1fr);gap:6px;">
                ${['#0ea5e9', '#6366f1', '#10b981', '#f59e0b', '#f43f5e', '#0f172a']
                  .map((c) => `<div style="height:24px;border-radius:6px;background:${c};border:1px solid #334155;"></div>`)
                  .join('')}
              </div>
            </div>
            <div class="card mono" style="border-color:rgba(6,182,212,0.45);display:flex;flex-direction:column;gap:5px;font-size:11px;">
              <div style="display:flex;justify-content:space-between;">
                <span style="color:#38bdf8;font-weight:700;">&lt;h2.hero-title&gt;</span>
                <span style="color:#94a3b8;font-size:10px;">480 × 78px</span>
              </div>
              <div style="display:flex;justify-content:space-between;"><span style="color:#64748b;">font-family</span><span>Inter, system-ui</span></div>
              <div style="display:flex;justify-content:space-between;"><span style="color:#64748b;">font-size</span><span>34px / 800</span></div>
              <div style="display:flex;justify-content:space-between;"><span style="color:#64748b;">line-height</span><span>39.1px</span></div>
            </div>
          `,
        })}
        <div class="webpage" style="background:#0b1120;justify-content:flex-start;padding-top:38px;">
          <div class="mono" style="align-self:center;padding:5px 14px;border-radius:999px;background:#0f172a;border:1px solid rgba(244,63,94,0.65);font-size:11px;font-weight:700;">
            ΔX: 44px · ΔY: 16px &nbsp;|&nbsp; A(220×96) ↔ B(220×96) · Esc
          </div>

          <h2 style="font-size:34px;font-weight:800;line-height:1.15;margin-top:10px;">
            Built-In Firefox Pixel Magnifier,<br/><span style="color:#38bdf8;">Typography &amp; Spacing Ruler.</span>
          </h2>

          <div style="display:flex;gap:44px;align-items:center;margin-top:10px;position:relative;padding:18px;outline:1px solid rgba(168,85,247,0.75);border-radius:10px;width:fit-content;">
            <div style="width:220px;height:96px;border-radius:8px;background:#1e293b;padding:14px;border:2px solid #6366f1;box-shadow:inset 0 0 0 100px rgba(99,102,241,0.12);">
              <div style="font-size:13px;font-weight:700;">Element A (Pinned)</div>
              <div class="mono" style="font-size:11px;color:#94a3b8;margin-top:6px;">Inter · 14px · 600</div>
            </div>

            <div style="position:absolute;left:238px;top:66px;width:44px;height:2px;background:#f43f5e;"></div>
            <div class="mono" style="position:absolute;left:260px;transform:translateX(-50%);top:38px;z-index:5;font-size:10px;background:#f43f5e;color:#fff;padding:2px 6px;border-radius:4px;font-weight:700;white-space:nowrap;">44px</div>

            <div style="width:220px;height:96px;border-radius:8px;background:#1e293b;padding:14px;border:2px solid #06b6d4;box-shadow:inset 0 0 0 100px rgba(6,182,212,0.12);position:relative;">
              <div style="font-size:13px;font-weight:700;">Element B (Hover)</div>
              <div class="mono" style="font-size:11px;color:#38bdf8;margin-top:6px;">#0EA5E9 · WCAG AA</div>
            </div>
          </div>

          <!-- Simulated Firefox Canvas Pixel Magnifier Loupe -->
          <div style="position:absolute;right:56px;bottom:84px;display:flex;flex-direction:column;align-items:center;gap:8px;">
            <div style="width:110px;height:110px;border-radius:50%;border:3px solid #38bdf8;box-shadow:0 12px 32px rgba(0,0,0,0.6);overflow:hidden;position:relative;background:repeating-linear-gradient(90deg,#0284c7 0 18px,#0ea5e9 18px 36px,#0369a1 36px 54px);">
              <div style="position:absolute;left:50%;top:50%;width:14px;height:14px;margin:-7px 0 0 -7px;border:2px solid #fff;box-shadow:0 0 0 1px #000;"></div>
            </div>
            <div class="mono" style="background:#0f172a;border:1px solid rgba(56,189,248,0.55);border-radius:999px;padding:4px 12px;font-size:11px;display:flex;align-items:center;gap:6px;box-shadow:0 8px 20px rgba(0,0,0,0.5);">
              <span style="width:10px;height:10px;border-radius:50%;background:#0ea5e9;display:inline-block;"></span>
              <span>#0EA5E9 · Pixel Loupe</span>
            </div>
          </div>

          <p style="font-size:14px;color:#94a3b8;max-width:460px;line-height:1.55;">
            No EyeDropper API in Firefox? DevSide includes a native zoomed Page Pixel Magnifier loupe, WCAG contrast checker, computed font inspector, Pesticide outlines &amp; overflow finder.
          </p>

          <div class="mono" style="position:absolute;left:38px;bottom:22px;padding:6px 12px;border-radius:999px;background:#0f172a;border:1px solid rgba(56,189,248,0.55);color:#38bdf8;font-size:11px;font-weight:700;">
            1200 × 900px · 2x · TW:xl · BS:xl
          </div>
        </div>
      </div>
    </div>
  </div>
`);

// Copy 128x128 icon
const iconSrc = path.join(ROOT, 'public', 'icons', 'icon128.png');
const iconDst = path.join(OUT_DIR, 'icon-128x128.png');
fs.copyFileSync(iconSrc, iconDst);
const iconBuf = fs.readFileSync(iconDst);
const iw = iconBuf.readUInt32BE(16);
const ih = iconBuf.readUInt32BE(20);
if (iw !== 128 || ih !== 128) {
  throw new Error(`Expected 128x128 icon, got ${iw}x${ih}`);
}
console.log(`Generated store-assets/firefox/icon-128x128.png (${iw}x${ih})`);

const ARTBOARDS = [
  { name: 'screenshot-1-workbench-2400x1800.png', html: shot1 },
  { name: 'screenshot-2-lighthouse-2400x1800.png', html: shot2 },
  { name: 'screenshot-3-screenshot-studio-2400x1800.png', html: shot3 },
  { name: 'screenshot-4-api-tester-2400x1800.png', html: shot4 },
  { name: 'screenshot-5-firefox-color-layout-2400x1800.png', html: shot5 },
];

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'devside-fx-assets-'));

try {
  for (const board of ARTBOARDS) {
    const htmlPath = path.join(tmpDir, `${board.name}.html`);
    const outPath = path.join(OUT_DIR, board.name);
    fs.writeFileSync(htmlPath, board.html, 'utf8');

    execFileSync(
      BROWSER,
      [
        '--headless=new',
        '--disable-gpu',
        '--hide-scrollbars',
        '--no-first-run',
        '--no-default-browser-check',
        '--force-device-scale-factor=2',
        '--window-size=1200,900',
        `--screenshot=${outPath}`,
        pathToFileURL(htmlPath).href,
      ],
      { stdio: 'pipe', timeout: 30_000 },
    );

    const buf = fs.readFileSync(outPath);
    const w = buf.readUInt32BE(16);
    const h = buf.readUInt32BE(20);
    if (w !== 2400 || h !== 1800) {
      throw new Error(`${board.name} rendered as ${w}x${h}, expected 2400x1800`);
    }
    console.log(`Generated store-assets/firefox/${board.name} (${w}x${h}, ${(buf.length / 1024).toFixed(1)} KB)`);
  }
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
