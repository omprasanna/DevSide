/**
 * Packages release archives into release/:
 *   - devside-chromium-v<version>.zip (Microsoft Edge Add-ons + GitHub Release)
 *   - devside-firefox-v<version>.zip  (Firefox Add-ons AMO)
 *   - devside-source-v<version>.zip   (Clean source code for Firefox AMO review)
 */
import fs from 'node:fs';
import path from 'node:path';
import archiver from 'archiver';

const ROOT = process.cwd();
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const VERSION = pkg.version;
const RELEASE_DIR = path.join(ROOT, 'release');

function zipDirectory(sourceDir, outPath) {
  return new Promise((resolve, reject) => {
    const output = fs.createWriteStream(outPath);
    const archive = archiver('zip', { zlib: { level: 9 } });

    output.on('close', () => resolve(archive.pointer()));
    archive.on('error', reject);
    archive.pipe(output);
    archive.directory(sourceDir, false);
    archive.finalize();
  });
}

function zipSourceArchive(outPath) {
  return new Promise((resolve, reject) => {
    const output = fs.createWriteStream(outPath);
    const archive = archiver('zip', { zlib: { level: 9 } });

    output.on('close', () => resolve(archive.pointer()));
    archive.on('error', reject);
    archive.pipe(output);

    const includeDirs = ['src', 'scripts', 'public'];
    for (const dir of includeDirs) {
      const full = path.join(ROOT, dir);
      if (fs.existsSync(full)) {
        archive.directory(full, dir);
      }
    }

    const includeFiles = [
      'sidepanel.html',
      'editor.html',
      'package.json',
      'package-lock.json',
      'tsconfig.json',
      'vite.config.ts',
      'vitest.config.ts',
      'tailwind.config.ts',
      'postcss.config.js',
      'README.md',
      'PRIVACY.md',
      'LICENSE',
    ];
    for (const file of includeFiles) {
      const full = path.join(ROOT, file);
      if (fs.existsSync(full)) {
        archive.file(full, { name: file });
      }
    }

    archive.finalize();
  });
}

async function main() {
  const chromiumDir = path.join(ROOT, 'dist', 'chromium');
  const firefoxDir = path.join(ROOT, 'dist', 'firefox');

  if (!fs.existsSync(chromiumDir) || !fs.existsSync(firefoxDir)) {
    throw new Error('dist/chromium or dist/firefox not found. Run `npm run build` first.');
  }

  fs.mkdirSync(RELEASE_DIR, { recursive: true });

  const chromiumZip = path.join(RELEASE_DIR, `devside-chromium-v${VERSION}.zip`);
  const firefoxZip = path.join(RELEASE_DIR, `devside-firefox-v${VERSION}.zip`);
  const sourceZip = path.join(RELEASE_DIR, `devside-source-v${VERSION}.zip`);

  const [cBytes, fBytes, sBytes] = await Promise.all([
    zipDirectory(chromiumDir, chromiumZip),
    zipDirectory(firefoxDir, firefoxZip),
    zipSourceArchive(sourceZip),
  ]);

  console.log(`Packaged release archives (v${VERSION}):`);
  console.log(`  - ${path.relative(ROOT, chromiumZip)} (${(cBytes / 1024).toFixed(1)} KB)`);
  console.log(`  - ${path.relative(ROOT, firefoxZip)} (${(fBytes / 1024).toFixed(1)} KB)`);
  console.log(`  - ${path.relative(ROOT, sourceZip)} (${(sBytes / 1024).toFixed(1)} KB)`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
