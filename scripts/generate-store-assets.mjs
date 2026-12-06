/**
 * Renders pixel-exact PNG promotional tiles and store screenshots into store-assets/
 * using locally installed Microsoft Edge or Google Chrome in headless mode:
 *   - small-promo-440x280.png   (440 x 280)
 *   - large-promo-1400x560.png  (1400 x 560)
 *   - screenshot-1-workbench-1280x800.png   (1280 x 800)
 *   - screenshot-2-lighthouse-1280x800.png  (1280 x 800)
 *   - screenshot-3-screenshot-studio-1280x800.png (1280 x 800)
 *   - screenshot-4-api-tester-1280x800.png  (1280 x 800)
 *   - screenshot-5-inspect-layout-1280x800.png (1280 x 800)
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const ROOT = process.cwd();
const OUT_DIR = path.join(ROOT, 'store-assets');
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
    width: 100%;
    height: 100%;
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
      radial-gradient(circle at 18% 20%, rgba(6, 182, 212, 0.22), transparent 45%),
      radial-gradient(circle at 84% 82%, rgba(99, 102, 241, 0.24), transparent 48%),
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
    background: rgba(15, 23, 42, 0.85);
    color: #7dd3fc;
  }
  .sidepanel {
    width: 392px;
    height: 100%;
    background: #020617;
    border-left: 1px solid #1e293b;
    display: flex;
    flex-direction: column;
    overflow: hidden;
  }
  .sp-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 12px 14px;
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
    background: transparent;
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
  .browser-frame {
    width: 1180px;
    height: 700px;
    border-radius: 16px;
    border: 1px solid rgba(148, 163, 184, 0.22);
    overflow: hidden;
    background: #0f172a;
    box-shadow: 0 30px 80px rgba(0, 0, 0, 0.65);
    display: flex;
    flex-direction: column;
  }
  .browser-top {
    height: 38px;
    background: #0b1120;
    border-bottom: 1px solid #1e293b;
    display: flex;
    align-items: center;
    padding: 0 14px;
    gap: 12px;
  }
  .dots { display: flex; gap: 6px; }
  .dot { width: 10px; height: 10px; border-radius: 50%; }
  .addr {
    flex: 1;
    max-width: 520px;
    height: 24px;
    background: #1e293b;
    border-radius: 999px;
    padding: 0 12px;
    display: flex;
    align-items: center;
    font-size: 11px;
    color: #cbd5e1;
  }
  .browser-main {
    flex: 1;
    display: flex;
    overflow: hidden;
  }
  .webpage {
    flex: 1;
    padding: 36px 40px;
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 18px;
    position: relative;
    overflow: hidden;
  }
`;

function sidePanelShell({ activeCat, tools, activeTool, subtitle, bodyHtml }) {
  const cats = ['Data', 'Web', 'Inspect', 'Utils'];
  return `
    <div class="sidepanel">
      <div class="sp-header">
        <div style="display:flex;align-items:center;gap:9px;">
          <div class="brand-mark mono" style="width:28px;height:28px;border-radius:7px;font-size:12px;">&gt;_</div>
          <div>
            <div style="font-size:13px;font-weight:700;">DevSide</div>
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

function wrapDoc(width, height, body) {
  return `<!doctype html>
<html>
<head><meta charset="utf-8" /><style>${BASE_CSS} body { width:${width}px; height:${height}px; }</style></head>
<body>${body}</body>
</html>`;
}

// 1. Small Promotional Tile (440 x 280)
const smallPromoHtml = wrapDoc(
  440,
  280,
  `
  <div class="grid-bg" style="width:440px;height:280px;padding:24px 26px;display:flex;flex-direction:column;justify-content:space-between;position:relative;">
    <div style="display:flex;align-items:center;justify-content:space-between;">
      <div style="display:flex;align-items:center;gap:12px;">
        <div class="brand-mark mono" style="width:46px;height:46px;border-radius:12px;font-size:20px;">&gt;_</div>
        <div>
          <div style="font-size:26px;font-weight:800;letter-spacing:-0.02em;line-height:1;">DevSide</div>
          <div style="font-size:11px;color:#38bdf8;font-weight:600;margin-top:3px;">SIDE-PANEL DEV WORKBENCH</div>
        </div>
      </div>
      <span class="mono" style="font-size:10px;padding:4px 8px;border-radius:999px;background:rgba(16,185,129,0.16);border:1px solid rgba(16,185,129,0.4);color:#6ee7b7;">v2.0</span>
    </div>

    <div style="font-size:17px;font-weight:700;line-height:1.35;color:#e2e8f0;">
      16 Essential Developer Tools.<br/>
      <span style="color:#38bdf8;">Zero Telemetry.</span> Always One Click Away.
    </div>

    <div style="display:flex;flex-wrap:wrap;gap:6px;">
      <span class="pill" style="padding:4px 9px;font-size:10.5px;">Full Screenshots</span>
      <span class="pill" style="padding:4px 9px;font-size:10.5px;border-color:rgba(16,185,129,0.4);color:#6ee7b7;">Lighthouse Audit</span>
      <span class="pill" style="padding:4px 9px;font-size:10.5px;border-color:rgba(168,85,247,0.4);color:#d8b4fe;">API Tester</span>
      <span class="pill" style="padding:4px 9px;font-size:10.5px;border-color:rgba(245,158,11,0.4);color:#fcd34d;">JSON · JWT · Regex</span>
    </div>
  </div>
`,
);

// 2. Large Promotional Tile (1400 x 560)
const largePromoHtml = wrapDoc(
  1400,
  560,
  `
  <div class="grid-bg" style="width:1400px;height:560px;padding:48px 64px;display:flex;align-items:center;justify-content:space-between;gap:48px;position:relative;">
    <div style="flex:1;display:flex;flex-direction:column;gap:20px;max-width:680px;">
      <div style="display:flex;align-items:center;gap:14px;">
        <div class="brand-mark mono" style="width:56px;height:56px;border-radius:14px;font-size:24px;">&gt;_</div>
        <div>
          <div style="font-size:14px;font-weight:700;letter-spacing:0.12em;color:#38bdf8;">DEVSIDE v2.0</div>
          <div style="font-size:13px;color:#94a3b8;">Local-First · Zero Telemetry · Open Source</div>
        </div>
      </div>

      <h1 style="font-size:46px;font-weight:800;line-height:1.1;letter-spacing:-0.03em;">
        Your Side Panel, Upgraded to a <span style="background:linear-gradient(90deg,#38bdf8,#818cf8);-webkit-background-clip:text;color:transparent;">16-Tool Dev Workbench.</span>
      </h1>

      <p style="font-size:17px;line-height:1.5;color:#cbd5e1;">
        Capture &amp; redact full-page screenshots, run cross-browser Lighthouse audits, test REST APIs with cURL, inspect page storage &amp; CSS layouts, and format JSON/JWT/Regex right next to your active tab.
      </p>

      <div style="display:flex;flex-wrap:wrap;gap:10px;margin-top:4px;">
        <span class="pill">Full-Page Screenshot + Blur</span>
        <span class="pill" style="border-color:rgba(16,185,129,0.45);color:#6ee7b7;">Lighthouse 4-Category Audit</span>
        <span class="pill" style="border-color:rgba(168,85,247,0.45);color:#d8b4fe;">Pro-Lite API Tester</span>
        <span class="pill" style="border-color:rgba(245,158,11,0.45);color:#fcd34d;">Storage · Layout · Meta</span>
      </div>
    </div>

    <!-- Floating Side Panel Showcase -->
    <div style="width:540px;height:464px;border-radius:18px;border:1px solid rgba(56,189,248,0.35);background:#0b1120;box-shadow:0 32px 72px rgba(0,0,0,0.65);overflow:hidden;display:flex;flex-direction:column;">
      <div style="padding:14px 18px;background:#0f172a;border-bottom:1px solid #1e293b;display:flex;justify-content:space-between;align-items:center;">
        <span style="font-size:13px;font-weight:700;color:#e2e8f0;">DevSide — Active Workbench</span>
        <span class="mono" style="font-size:11px;color:#38bdf8;">Ctrl+K Command Palette</span>
      </div>
      <div style="padding:18px;display:grid;grid-template-columns:1fr 1fr;gap:14px;flex:1;">
        <!-- Mini Lighthouse card -->
        <div class="card" style="display:flex;flex-direction:column;justify-content:space-between;">
          <div style="font-size:11px;font-weight:700;color:#38bdf8;text-transform:uppercase;">Lighthouse Audit</div>
          <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:6px;text-align:center;margin:8px 0;">
            ${[
              ['98', 'Perf', '#10b981'],
              ['94', 'A11y', '#10b981'],
              ['100', 'Best', '#10b981'],
              ['92', 'SEO', '#10b981'],
            ]
              .map(
                ([s, l, c]) => `
              <div>
                <div class="mono" style="width:42px;height:42px;margin:0 auto;border-radius:50%;border:3px solid ${c};display:flex;align-items:center;justify-content:center;font-size:13px;font-weight:800;color:${c};">${s}</div>
                <div style="font-size:9px;color:#94a3b8;margin-top:4px;">${l}</div>
              </div>`,
              )
              .join('')}
          </div>
          <div class="mono" style="font-size:10px;color:#94a3b8;">TTFB 118ms · LCP 1.1s · CLS 0.01</div>
        </div>

        <!-- Mini API Tester card -->
        <div class="card" style="display:flex;flex-direction:column;gap:8px;">
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <span style="font-size:11px;font-weight:700;color:#c084fc;text-transform:uppercase;">API Tester</span>
            <span class="mono" style="font-size:10px;padding:2px 6px;border-radius:4px;background:rgba(16,185,129,0.2);color:#6ee7b7;">200 OK · 64ms</span>
          </div>
          <div class="mono" style="font-size:10.5px;padding:6px 8px;border-radius:6px;background:#020617;border:1px solid #1e293b;color:#38bdf8;">POST /api/v2/deploy</div>
          <div class="mono" style="font-size:10px;color:#a7f3d0;background:#020617;padding:8px;border-radius:6px;line-height:1.45;">
            { "status": "live",<br/>&nbsp;&nbsp;"region": "global",<br/>&nbsp;&nbsp;"telemetry": false }
          </div>
        </div>

        <!-- Mini Screenshot + Redact card -->
        <div class="card" style="display:flex;flex-direction:column;gap:8px;">
          <div style="font-size:11px;font-weight:700;color:#f59e0b;text-transform:uppercase;">Screenshot + Redact</div>
          <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:6px;text-align:center;">
            <div style="padding:7px 4px;border-radius:6px;background:#1e293b;font-size:10px;font-weight:600;">Visible</div>
            <div style="padding:7px 4px;border-radius:6px;background:#0891b2;font-size:10px;font-weight:700;">Full Page</div>
            <div style="padding:7px 4px;border-radius:6px;background:#1e293b;font-size:10px;font-weight:600;">Region</div>
          </div>
          <div style="font-size:11px;color:#cbd5e1;line-height:1.4;">Draw arrows, highlight boxes &amp; irreversibly blur API keys before copying PNG.</div>
        </div>

        <!-- Mini Data & Inspect card -->
        <div class="card" style="display:flex;flex-direction:column;gap:8px;">
          <div style="font-size:11px;font-weight:700;color:#34d399;text-transform:uppercase;">16 Tools · 4 Categories</div>
          <div class="mono" style="font-size:10.5px;color:#cbd5e1;line-height:1.65;">
            <span style="color:#38bdf8;">Data:</span> JSON · JWT · Regex · Diff<br/>
            <span style="color:#c084fc;">Web:</span> API · Storage · URL<br/>
            <span style="color:#fbbf24;">Inspect:</span> Color · Shot · Audit · Layout<br/>
            <span style="color:#34d399;">Utils:</span> Encode · Cron · IDs · Notes
          </div>
        </div>
      </div>
    </div>
  </div>
`,
);

// 3. Screenshot 1 — Workbench Overview & JSON Tree (1280 x 800)
const shot1Html = wrapDoc(
  1280,
  800,
  `
  <div class="grid-bg" style="width:1280px;height:800px;display:flex;align-items:center;justify-content:center;">
    <div class="browser-frame">
      <div class="browser-top">
        <div class="dots"><div class="dot" style="background:#ef4444;"></div><div class="dot" style="background:#f59e0b;"></div><div class="dot" style="background:#10b981;"></div></div>
        <div class="addr mono">https://docs.api.dev/v2/responses</div>
        <div style="margin-left:auto;display:flex;align-items:center;gap:8px;">
          <div class="brand-mark mono" style="width:22px;height:22px;border-radius:5px;font-size:10px;">&gt;_</div>
          <span style="font-size:11px;color:#94a3b8;">DevSide Open</span>
        </div>
      </div>
      <div class="browser-main">
        <div class="webpage grid-bg">
          <span class="pill" style="width:fit-content;">16 TOOLS · 4 CATEGORIES · ZERO TELEMETRY</span>
          <h2 style="font-size:40px;font-weight:800;line-height:1.12;letter-spacing:-0.02em;">
            Stop pasting tokens &amp; JSON<br/>into <span style="color:#38bdf8;">random websites.</span>
          </h2>
          <p style="font-size:16px;color:#cbd5e1;max-width:560px;line-height:1.55;">
            Format and search nested JSON trees, decode JWT claims offline, test ReDoS-safe regexes in a Web Worker, and compare diffs right beside your active tab.
          </p>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;max-width:560px;margin-top:8px;">
            <div class="card">
              <div style="font-size:12px;font-weight:700;color:#38bdf8;">Categorized 2-Row Nav</div>
              <div style="font-size:11px;color:#94a3b8;margin-top:4px;">Data · Web · Inspect · Utils — built cleanly for narrow 320px side panels.</div>
            </div>
            <div class="card">
              <div style="font-size:12px;font-weight:700;color:#a78bfa;">Instant Ctrl+K Palette</div>
              <div style="font-size:11px;color:#94a3b8;margin-top:4px;">Fuzzy-jump to all 16 tools or trigger screenshots, audits &amp; inspection.</div>
            </div>
            <div class="card">
              <div style="font-size:12px;font-weight:700;color:#34d399;">Right-Click Context Menu</div>
              <div style="font-size:11px;color:#94a3b8;margin-top:4px;">Highlight any JSON, JWT, cURL, or URL on a webpage → "Inspect in DevSide".</div>
            </div>
            <div class="card">
              <div style="font-size:12px;font-weight:700;color:#fbbf24;">Dark &amp; Light Modes</div>
              <div style="font-size:11px;color:#94a3b8;margin-top:4px;">Remembers your theme, active tab, color history, and recent inputs locally.</div>
            </div>
          </div>
        </div>
        ${sidePanelShell({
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
            <div class="card mono" style="flex:1;font-size:11.5px;line-height:1.7;color:#e2e8f0;">
              <div>▾ <span style="color:#94a3b8;">{6}</span></div>
              <div style="padding-left:14px;border-left:1px solid #334155;">
                <div><span style="color:#67e8f9;">name:</span> <span style="color:#6ee7b7;">"DevSide"</span></div>
                <div><span style="color:#67e8f9;">version:</span> <span style="color:#6ee7b7;">"2.0.0"</span></div>
                <div><span style="color:#67e8f9;">telemetry:</span> <span style="color:#f43f5e;font-style:italic;">null</span></div>
                <div><span style="color:#67e8f9;">costInINR:</span> <span style="color:#fcd34d;">0</span></div>
                <div>▾ <span style="color:#67e8f9;">browsers:</span> <span style="color:#94a3b8;">[3]</span></div>
                <div style="padding-left:14px;border-left:1px solid #334155;">
                  <div><span style="color:#67e8f9;">0:</span> <span style="color:#6ee7b7;">"Microsoft Edge"</span></div>
                  <div><span style="color:#67e8f9;">1:</span> <span style="color:#6ee7b7;">"Firefox"</span></div>
                  <div><span style="color:#67e8f9;">2:</span> <span style="color:#6ee7b7;">"Chrome / Brave"</span></div>
                </div>
                <div>▾ <span style="color:#67e8f9;">features:</span> <span style="color:#94a3b8;">{4}</span></div>
                <div style="padding-left:14px;border-left:1px solid #334155;">
                  <div><span style="color:#67e8f9;">fullScreenshot:</span> <span style="color:#d8b4fe;">true</span></div>
                  <div><span style="color:#67e8f9;">lighthouseAudit:</span> <span style="color:#d8b4fe;">true</span></div>
                  <div><span style="color:#67e8f9;">apiTester:</span> <span style="color:#d8b4fe;">true</span></div>
                </div>
              </div>
            </div>
          `,
        })}
      </div>
    </div>
  </div>
`,
);

// 4. Screenshot 2 — Lighthouse Page Audit (1280 x 800)
const shot2Html = wrapDoc(
  1280,
  800,
  `
  <div class="grid-bg" style="width:1280px;height:800px;display:flex;align-items:center;justify-content:center;">
    <div class="browser-frame">
      <div class="browser-top">
        <div class="dots"><div class="dot" style="background:#ef4444;"></div><div class="dot" style="background:#f59e0b;"></div><div class="dot" style="background:#10b981;"></div></div>
        <div class="addr mono">https://app.example.com/landing</div>
      </div>
      <div class="browser-main">
        <div class="webpage" style="background:linear-gradient(160deg,#0b1120,#0f172a);">
          <span class="pill" style="width:fit-content;border-color:rgba(16,185,129,0.45);color:#6ee7b7;">CROSS-BROWSER LIGHTHOUSE AUDIT</span>
          <h2 style="font-size:36px;font-weight:800;line-height:1.15;">
            Instant 4-Category Audits.<br/><span style="color:#34d399;">Zero Debugging Banners.</span>
          </h2>
          <p style="font-size:15px;color:#cbd5e1;max-width:540px;line-height:1.5;">
            Measure real TTFB, FCP, LCP, CLS, WCAG AA contrast, SEO meta tags, and security best practices on Edge, Firefox, and Chrome—and click any issue to highlight the exact element live on the page.
          </p>
          <!-- Simulated webpage block with live pulse highlight -->
          <div style="margin-top:8px;padding:20px;border-radius:12px;background:#1e293b;border:1px solid #334155;max-width:540px;position:relative;">
            <div style="font-size:16px;font-weight:700;color:#f8fafc;">Sample Product Hero Card</div>
            <div style="margin-top:8px;padding:8px 10px;border-radius:6px;border:3px solid #f43f5e;background:rgba(244,63,94,0.16);box-shadow:0 0 0 5px rgba(244,63,94,0.22);display:inline-block;">
              <span style="font-size:13px;color:#94a3b8;">Low-contrast caption text highlighted live on page</span>
            </div>
            <div class="mono" style="position:absolute;right:14px;top:14px;font-size:10px;padding:3px 8px;border-radius:4px;background:#f43f5e;color:#fff;font-weight:700;">p.muted · 2.4:1 Fail</div>
          </div>
        </div>
        ${sidePanelShell({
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
              <div style="font-size:10.5px;color:#cbd5e1;">1 text element below 4.5:1 AA ratio</div>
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
      </div>
    </div>
  </div>
`,
);

// 5. Screenshot 3 — Screenshot Studio + Full-Tab Annotator & Blur/Redact (1280 x 800)
const shot3Html = wrapDoc(
  1280,
  800,
  `
  <div class="grid-bg" style="width:1280px;height:800px;display:flex;align-items:center;justify-content:center;">
    <div class="browser-frame">
      <div class="browser-top">
        <div class="dots"><div class="dot" style="background:#ef4444;"></div><div class="dot" style="background:#f59e0b;"></div><div class="dot" style="background:#10b981;"></div></div>
        <div class="addr mono">extension://devside/editor.html — Screenshot Annotator &amp; Redact</div>
      </div>
      <div class="browser-main">
        <!-- Left: Full-Tab Annotator Showcase -->
        <div class="webpage" style="padding:22px 26px;justify-content:flex-start;gap:14px;background:#020617;">
          <div style="display:flex;align-items:center;justify-content:space-between;padding:8px 12px;border-radius:10px;background:#0f172a;border:1px solid #1e293b;">
            <div style="display:flex;gap:6px;font-size:11px;font-weight:600;">
              <span style="padding:5px 9px;border-radius:6px;background:#0891b2;color:#fff;">↗ Arrow</span>
              <span style="padding:5px 9px;border-radius:6px;background:#1e293b;color:#cbd5e1;">□ Box</span>
              <span style="padding:5px 9px;border-radius:6px;background:#4f46e5;color:#fff;">▦ Blur / Redact</span>
              <span style="padding:5px 9px;border-radius:6px;background:#1e293b;color:#cbd5e1;">T Text</span>
              <span style="padding:5px 9px;border-radius:6px;background:#1e293b;color:#cbd5e1;">✂ Crop</span>
            </div>
            <div style="display:flex;gap:6px;font-size:11px;font-weight:600;">
              <span style="padding:5px 9px;border-radius:6px;background:#1e293b;">Copy PNG</span>
              <span style="padding:5px 9px;border-radius:6px;background:#0891b2;">↓ PNG</span>
            </div>
          </div>

          <!-- Mock annotated screenshot canvas -->
          <div style="flex:1;border-radius:12px;border:1px solid #334155;background:#0f172a;padding:24px;position:relative;display:flex;flex-direction:column;gap:14px;">
            <div style="font-size:18px;font-weight:800;">Account API Settings</div>
            <div style="display:flex;align-items:center;gap:12px;">
              <span style="font-size:12px;color:#94a3b8;width:110px;">Production Key:</span>
              <!-- Simulated pixelated mosaic blur block -->
              <div style="width:240px;height:28px;border-radius:4px;border:2px dashed #818cf8;background:repeating-conic-gradient(#334155 0% 25%, #1e293b 0% 50%) 0 0 / 12px 12px;position:relative;">
                <span class="mono" style="position:absolute;right:-118px;top:4px;font-size:10px;background:#4f46e5;color:#fff;padding:2px 6px;border-radius:4px;">Pixel-Redacted!</span>
              </div>
            </div>
            <div style="display:flex;align-items:center;gap:12px;">
              <span style="font-size:12px;color:#94a3b8;width:110px;">Webhook URL:</span>
              <div class="mono" style="padding:6px 10px;border-radius:6px;background:#020617;border:2px solid #f43f5e;font-size:12px;color:#e2e8f0;">https://api.myapp.dev/hooks/deploy</div>
            </div>
            <!-- Crisp SVG arrow annotation -->
            <svg width="260" height="90" style="position:absolute;left:340px;top:145px;pointer-events:none;">
              <defs>
                <marker id="ah" markerWidth="10" markerHeight="10" refX="8" refY="3" orient="auto">
                  <path d="M0,0 L0,6 L9,3 z" fill="#f43f5e" />
                </marker>
              </defs>
              <line x1="150" y1="68" x2="25" y2="18" stroke="#f43f5e" stroke-width="4" stroke-linecap="round" marker-end="url(#ah)" />
            </svg>
            <div style="position:absolute;left:470px;top:210px;background:#020617;border:1px solid #f43f5e;color:#fda4af;padding:5px 10px;border-radius:6px;font-size:12px;font-weight:700;">
              Check retry header here!
            </div>

            <div style="margin-top:auto;padding-top:16px;border-top:1px solid #1e293b;display:flex;justify-content:space-between;align-items:center;">
              <span style="font-size:13px;font-weight:700;color:#38bdf8;">Full-Page Scroll-Stitch + Irreversible Mosaic Redaction</span>
              <span class="mono" style="font-size:11px;color:#94a3b8;">1440 × 3820px · PNG / WebP</span>
            </div>
          </div>
        </div>
        ${sidePanelShell({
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
                <div style="height:54px;border-radius:6px;background:rgba(6,182,212,0.16);border:1px solid rgba(6,182,212,0.35);"></div>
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
      </div>
    </div>
  </div>
`,
);

// 6. Screenshot 4 — Pro-Lite API Tester (1280 x 800)
const shot4Html = wrapDoc(
  1280,
  800,
  `
  <div class="grid-bg" style="width:1280px;height:800px;display:flex;align-items:center;justify-content:center;">
    <div class="browser-frame">
      <div class="browser-top">
        <div class="dots"><div class="dot" style="background:#ef4444;"></div><div class="dot" style="background:#f59e0b;"></div><div class="dot" style="background:#10b981;"></div></div>
        <div class="addr mono">http://localhost:3000/dashboard</div>
      </div>
      <div class="browser-main">
        <div class="webpage grid-bg">
          <span class="pill" style="width:fit-content;border-color:rgba(168,85,247,0.45);color:#d8b4fe;">API TESTER + STORAGE INSPECTOR</span>
          <h2 style="font-size:38px;font-weight:800;line-height:1.15;">
            Test REST APIs &amp; Inspect<br/><span style="color:#c084fc;">Storage Without Leaving Your Tab.</span>
          </h2>
          <p style="font-size:15.5px;color:#cbd5e1;max-width:550px;line-height:1.55;">
            Import cURL commands straight from DevTools, send GET/POST/PUT/PATCH/DELETE requests with Bearer/Basic/API Key auth, inspect responses in the JSON Tree, and save collections locally.
          </p>
          <div style="display:flex;flex-direction:column;gap:10px;max-width:540px;margin-top:6px;">
            <div class="card mono" style="font-size:11.5px;line-height:1.55;color:#cbd5e1;">
              <span style="color:#38bdf8;">$</span> curl -X POST 'https://api.example.com/v2/items' \<br/>
              &nbsp;&nbsp;-H 'Authorization: Bearer eyJhbGci...' \<br/>
              &nbsp;&nbsp;--data-raw '{"env":"staging","dryRun":true}'
            </div>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
              <div class="card">
                <div style="font-size:12px;font-weight:700;color:#38bdf8;">1-Click Cross-Tool Handoff</div>
                <div style="font-size:11px;color:#94a3b8;margin-top:3px;">Decode Bearer tokens in JWT Tool or open JSON responses in JSON Tree.</div>
              </div>
              <div class="card">
                <div style="font-size:12px;font-weight:700;color:#34d399;">Page Storage &amp; Cookies</div>
                <div style="font-size:11px;color:#94a3b8;margin-top:3px;">View, search, edit, export &amp; clear localStorage, sessionStorage &amp; cookies.</div>
              </div>
            </div>
          </div>
        </div>
        ${sidePanelShell({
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
              <div class="mono" style="flex:1;padding:9px;border-radius:7px;background:#020617;border:1px solid #1e293b;font-size:11px;line-height:1.55;color:#e2e8f0;">
                {<br/>
                &nbsp;&nbsp;<span style="color:#67e8f9;">"id"</span>: <span style="color:#6ee7b7;">"01JF9X4K2P8M"</span>,<br/>
                &nbsp;&nbsp;<span style="color:#67e8f9;">"status"</span>: <span style="color:#6ee7b7;">"deployed"</span>,<br/>
                &nbsp;&nbsp;<span style="color:#67e8f9;">"latencyMs"</span>: <span style="color:#fcd34d;">84</span><br/>
                }
              </div>
            </div>
          `,
        })}
      </div>
    </div>
  </div>
`,
);

// 7. Screenshot 5 — Color & Font Inspector + CSS Layout & Spacing Debugger (1280 x 800)
const shot5Html = wrapDoc(
  1280,
  800,
  `
  <div class="grid-bg" style="width:1280px;height:800px;display:flex;align-items:center;justify-content:center;">
    <div class="browser-frame">
      <div class="browser-top">
        <div class="dots"><div class="dot" style="background:#ef4444;"></div><div class="dot" style="background:#f59e0b;"></div><div class="dot" style="background:#10b981;"></div></div>
        <div class="addr mono">https://design.devside.dev/components</div>
      </div>
      <div class="browser-main">
        <!-- Simulated webpage with Pesticide CSS outlines + Spacing Ruler + Breakpoint Badge -->
        <div class="webpage" style="background:#0b1120;justify-content:flex-start;padding-top:34px;">
          <div style="align-self:center;padding:5px 14px;border-radius:999px;background:#0f172a;border:1px solid rgba(244,63,94,0.65);font-size:11px;font-weight:700;" class="mono">
            ΔX: 24px · ΔY: 16px &nbsp;|&nbsp; A(220×84) ↔ B(220×84) · Esc
          </div>

          <h2 style="font-size:34px;font-weight:800;line-height:1.15;margin-top:8px;">
            Color, Typography &amp;<br/><span style="color:#38bdf8;">Pixel-Exact CSS Layout Debugging.</span>
          </h2>

          <!-- Two outlined cards with crimson spacing ruler between them -->
          <div style="display:flex;gap:24px;align-items:center;margin-top:12px;position:relative;padding:18px;outline:1px solid rgba(168,85,247,0.75);border-radius:10px;">
            <div style="width:220px;height:96px;border-radius:8px;background:#1e293b;padding:14px;border:2px solid #6366f1;box-shadow:inset 0 0 0 100px rgba(99,102,241,0.12);">
              <div style="font-size:13px;font-weight:700;">Element A (Pinned)</div>
              <div class="mono" style="font-size:11px;color:#94a3b8;margin-top:6px;">Inter · 14px · 600</div>
            </div>

            <!-- Crimson horizontal spacing guide -->
            <div style="position:absolute;left:238px;top:64px;width:24px;height:2px;background:#f43f5e;"></div>
            <div class="mono" style="position:absolute;left:236px;top:40px;font-size:10px;background:#f43f5e;color:#fff;padding:1px 5px;border-radius:4px;font-weight:700;">24px</div>

            <div style="width:220px;height:96px;border-radius:8px;background:#1e293b;padding:14px;border:2px solid #06b6d4;box-shadow:inset 0 0 0 100px rgba(6,182,212,0.12);">
              <div style="font-size:13px;font-weight:700;">Element B (Hover)</div>
              <div class="mono" style="font-size:11px;color:#38bdf8;margin-top:6px;">#0EA5E9 · WCAG AA</div>
            </div>
          </div>

          <p style="font-size:13.5px;color:#94a3b8;max-width:520px;line-height:1.5;">
            Sample colors with native EyeDropper (or built-in Firefox Pixel Magnifier), inspect computed fonts, toggle Pesticide CSS outlines, find horizontal overflow culprits, and measure gaps live.
          </p>

          <!-- Floating Breakpoint Badge -->
          <div class="mono" style="position:absolute;right:18px;bottom:18px;padding:6px 12px;border-radius:999px;background:#0f172a;border:1px solid rgba(56,189,248,0.55);color:#38bdf8;font-size:11px;font-weight:700;box-shadow:0 8px 20px rgba(0,0,0,0.45);">
            1280 × 800px · 2x · TW:xl · BS:xl
          </div>
        </div>
        ${sidePanelShell({
          activeCat: 'Inspect',
          tools: ['Color', 'Shot', 'Audit', 'Layout', 'Meta'],
          activeTool: 'Color',
          subtitle: 'Color & Font Inspector',
          bodyHtml: `
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;text-align:center;">
              <div style="padding:8px;border-radius:8px;background:#0891b2;font-size:11.5px;font-weight:700;">💧 Pick Screen Color</div>
              <div style="padding:8px;border-radius:8px;background:#1e293b;border:1px solid #334155;font-size:11.5px;font-weight:700;">⌖ Inspect Element</div>
            </div>
            <div class="card" style="display:flex;flex-direction:column;gap:8px;">
              <div style="display:flex;align-items:center;gap:10px;">
                <div style="width:44px;height:44px;border-radius:9px;background:#0ea5e9;border:1px solid #38bdf8;"></div>
                <div style="flex:1;">
                  <div class="mono" style="font-size:14px;font-weight:800;">#0EA5E9</div>
                  <div class="mono" style="font-size:10.5px;color:#94a3b8;">rgb(14, 165, 233) · hsl(199, 89%, 48%)</div>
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
            <div class="card" style="border-color:rgba(6,182,212,0.45);display:flex;flex-direction:column;gap:5px;font-size:11px;" class="mono">
              <div style="display:flex;justify-content:space-between;" class="mono">
                <span style="color:#38bdf8;font-weight:700;">&lt;h2.hero-title&gt;</span>
                <span style="color:#94a3b8;font-size:10px;">480 × 78px</span>
              </div>
              <div class="mono" style="display:flex;justify-content:space-between;"><span style="color:#64748b;">font-family</span><span>Inter, system-ui</span></div>
              <div class="mono" style="display:flex;justify-content:space-between;"><span style="color:#64748b;">font-size</span><span>34px / 800</span></div>
              <div class="mono" style="display:flex;justify-content:space-between;"><span style="color:#64748b;">line-height</span><span>39.1px</span></div>
            </div>
          `,
        })}
      </div>
    </div>
  </div>
`,
);

const ARTBOARDS = [
  { name: 'small-promo-440x280.png', width: 440, height: 280, html: smallPromoHtml },
  { name: 'large-promo-1400x560.png', width: 1400, height: 560, html: largePromoHtml },
  { name: 'screenshot-1-workbench-1280x800.png', width: 1280, height: 800, html: shot1Html },
  { name: 'screenshot-2-lighthouse-1280x800.png', width: 1280, height: 800, html: shot2Html },
  { name: 'screenshot-3-screenshot-studio-1280x800.png', width: 1280, height: 800, html: shot3Html },
  { name: 'screenshot-4-api-tester-1280x800.png', width: 1280, height: 800, html: shot4Html },
  { name: 'screenshot-5-inspect-layout-1280x800.png', width: 1280, height: 800, html: shot5Html },
];

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'devside-assets-'));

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
        '--force-device-scale-factor=1',
        `--window-size=${board.width},${board.height}`,
        `--screenshot=${outPath}`,
        pathToFileURL(htmlPath).href,
      ],
      { stdio: 'pipe', timeout: 30_000 },
    );

    // Verify exact PNG pixel dimensions from IHDR header
    const buf = fs.readFileSync(outPath);
    const w = buf.readUInt32BE(16);
    const h = buf.readUInt32BE(20);
    if (w !== board.width || h !== board.height) {
      throw new Error(`${board.name} rendered as ${w}x${h}, expected ${board.width}x${board.height}`);
    }
    console.log(`Generated store-assets/${board.name} (${w}x${h}, ${(buf.length / 1024).toFixed(1)} KB)`);
  }
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
