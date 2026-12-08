/**
 * Dual-target Manifest V3 build script for DevSide v2.0.
 * Outputs:
 *   - dist/chromium/  (Microsoft Edge Add-ons + Chrome/Brave/Arc Load Unpacked)
 *   - dist/firefox/   (Firefox Add-ons AMO with sidebar_action + Gecko metadata)
 */
import fs from 'node:fs';
import path from 'node:path';
import { build } from 'vite';
import react from '@vitejs/plugin-react';

const ROOT = process.cwd();
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const VERSION = pkg.version;

const DIST_DIR = path.join(ROOT, 'dist');
const STAGING_DIR = path.join(DIST_DIR, '.staging');
const CHROMIUM_DIR = path.join(DIST_DIR, 'chromium');
const FIREFOX_DIR = path.join(DIST_DIR, 'firefox');

function cleanDir(dir) {
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
}

function copyRecursive(src, dest) {
  fs.cpSync(src, dest, { recursive: true });
}

function createChromiumManifest() {
  return {
    manifest_version: 3,
    name: 'DevSide — Side-Panel Dev Workbench',
    short_name: 'DevSide',
    version: VERSION,
    description:
      'Side-panel dev workbench: Full-page screenshots, Lighthouse audit, API tester, JSON, JWT, Regex, Color, Storage & Layout.',
    icons: {
      '16': 'icons/icon16.png',
      '32': 'icons/icon32.png',
      '48': 'icons/icon48.png',
      '128': 'icons/icon128.png',
    },
    action: {
      default_title: 'Open DevSide Toolkit',
      default_icon: {
        '16': 'icons/icon16.png',
        '32': 'icons/icon32.png',
        '48': 'icons/icon48.png',
        '128': 'icons/icon128.png',
      },
    },
    side_panel: {
      default_path: 'sidepanel.html',
    },
    background: {
      service_worker: 'background.js',
      type: 'module',
    },
    permissions: ['sidePanel', 'activeTab', 'scripting', 'storage', 'contextMenus'],
    optional_host_permissions: ['<all_urls>'],
    commands: {
      'take-screenshot': {
        suggested_key: { default: 'Alt+Shift+S' },
        description: 'Take Screenshot (Full page, visible, or region)',
      },
    },
    content_security_policy: {
      extension_pages: "script-src 'self'; object-src 'self'",
    },
  };
}

function createFirefoxManifest() {
  return {
    manifest_version: 3,
    name: 'DevSide — Side-Panel Dev Workbench',
    short_name: 'DevSide',
    version: VERSION,
    description:
      'Sidebar dev workbench: Full-page screenshots, Lighthouse audit, API tester, JSON, JWT, Regex, Color, Storage & Layout.',
    icons: {
      '16': 'icons/icon16.png',
      '32': 'icons/icon32.png',
      '48': 'icons/icon48.png',
      '128': 'icons/icon128.png',
    },
    action: {
      default_title: 'Toggle DevSide Sidebar',
      default_icon: {
        '16': 'icons/icon16.png',
        '32': 'icons/icon32.png',
        '48': 'icons/icon48.png',
        '128': 'icons/icon128.png',
      },
    },
    sidebar_action: {
      default_panel: 'sidepanel.html',
      default_title: 'DevSide',
      default_icon: {
        '16': 'icons/icon16.png',
        '32': 'icons/icon32.png',
        '48': 'icons/icon48.png',
        '128': 'icons/icon128.png',
      },
    },
    background: {
      scripts: ['background.js'],
      type: 'module',
    },
    permissions: ['activeTab', 'scripting', 'storage', 'contextMenus'],
    optional_host_permissions: ['<all_urls>'],
    commands: {
      'take-screenshot': {
        suggested_key: { default: 'Alt+Shift+S' },
        description: 'Take Screenshot (Full page, visible, or region)',
      },
    },
    content_security_policy: {
      extension_pages: "script-src 'self'; object-src 'self'",
    },
    browser_specific_settings: {
      gecko: {
        id: 'devside@omprasanna.github.io',
        strict_min_version: '128.0',
        data_collection_permissions: {
          required: ['none'],
        },
      },
    },
  };
}

async function main() {
  cleanDir(DIST_DIR);
  cleanDir(STAGING_DIR);

  console.log('1/4 Building Side Panel & Screenshot Annotator React apps...');
  await build({
    configFile: false,
    root: ROOT,
    base: './',
    plugins: [react()],
    publicDir: path.join(ROOT, 'public'),
    build: {
      outDir: STAGING_DIR,
      emptyOutDir: true,
      target: 'es2022',
      rollupOptions: {
        input: {
          sidepanel: path.join(ROOT, 'sidepanel.html'),
          editor: path.join(ROOT, 'editor.html'),
        },
      },
    },
  });

  console.log('2/4 Building self-contained Background script...');
  await build({
    configFile: false,
    root: ROOT,
    publicDir: false,
    build: {
      outDir: STAGING_DIR,
      emptyOutDir: false,
      target: 'es2022',
      lib: {
        entry: path.join(ROOT, 'src', 'background.ts'),
        formats: ['es'],
        fileName: () => 'background.js',
      },
      rollupOptions: {
        output: {
          inlineDynamicImports: true,
        },
      },
    },
  });

  console.log('3/4 Building self-contained IIFE Content Scripts...');
  for (const script of [
    { entry: 'src/content.ts', out: 'content.js', name: 'DevSideContent' },
    { entry: 'src/pixel-picker.ts', out: 'pixel-picker.js', name: 'DevSidePixelPicker' },
    { entry: 'src/screenshot-selector.ts', out: 'screenshot-selector.js', name: 'DevSideRegionSelector' },
    { entry: 'src/take-screenshot.ts', out: 'take-screenshot.js', name: 'DevSideTakeScreenshot' },
    { entry: 'src/audit-collector.ts', out: 'audit-collector.js', name: 'DevSideAuditCollector' },
    { entry: 'src/layout-debugger.ts', out: 'layout-debugger.js', name: 'DevSideLayoutDebugger' },
  ]) {
    await build({
      configFile: false,
      root: ROOT,
      publicDir: false,
      build: {
        outDir: STAGING_DIR,
        emptyOutDir: false,
        target: 'es2022',
        lib: {
          entry: path.join(ROOT, script.entry),
          formats: ['iife'],
          name: script.name,
          fileName: () => script.out,
        },
        rollupOptions: {
          output: {
            inlineDynamicImports: true,
          },
        },
      },
    });
  }

  console.log('4/4 Assembling dist/chromium and dist/firefox targets...');
  cleanDir(CHROMIUM_DIR);
  cleanDir(FIREFOX_DIR);

  copyRecursive(STAGING_DIR, CHROMIUM_DIR);
  copyRecursive(STAGING_DIR, FIREFOX_DIR);

  // Chromium uses native EyeDropper, so pixel-picker.js is only needed in Firefox
  fs.rmSync(path.join(CHROMIUM_DIR, 'pixel-picker.js'), { force: true });

  fs.writeFileSync(
    path.join(CHROMIUM_DIR, 'manifest.json'),
    JSON.stringify(createChromiumManifest(), null, 2) + '\n',
  );
  fs.writeFileSync(
    path.join(FIREFOX_DIR, 'manifest.json'),
    JSON.stringify(createFirefoxManifest(), null, 2) + '\n',
  );

  // Clean up temporary staging folder
  fs.rmSync(STAGING_DIR, { recursive: true, force: true });

  console.log(`\nBuild complete (v${VERSION}):`);
  console.log('  - dist/chromium/ (Edge Add-ons + Chrome/Brave/Arc Load Unpacked)');
  console.log('  - dist/firefox/  (Firefox Add-ons AMO)');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
