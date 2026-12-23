// SPDX-FileCopyrightText: 2026 Judas Desloria
// SPDX-License-Identifier: MIT

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const firefox = process.argv.includes('--firefox');
const distDir = path.join(rootDir, firefox ? 'dist-firefox' : 'dist');

// 1. Run fresh production build
execFileSync(
  'node',
  [path.join(__dirname, 'build-extension.mjs'), ...(firefox ? ['--firefox'] : [])],
  {
    cwd: rootDir,
    stdio: 'inherit',
  },
);

// 2. Read and validate built manifest.json against Chrome Web Store limits
const manifest = JSON.parse(fs.readFileSync(path.join(distDir, 'manifest.json'), 'utf8'));
if (!manifest.name || manifest.name.length > 75) {
  throw new Error(`manifest.name must be 1..75 chars (got ${manifest.name?.length ?? 0})`);
}
if (!manifest.description || manifest.description.length > 132) {
  throw new Error(
    `manifest.description exceeds Chrome Web Store 132-char limit (got ${manifest.description?.length ?? 0})`,
  );
}
const zipName = `messenger-ux-revamp-${firefox ? 'firefox-' : ''}v${manifest.version}.zip`;
const zipPath = path.join(rootDir, zipName);

if (fs.existsSync(zipPath)) {
  fs.rmSync(zipPath, { force: true });
}

// 3. Zip contents of dist/ with manifest.json at archive root, excluding macOS junk files
execFileSync('zip', ['-r', '-X', zipPath, '.', '-x', '*.DS_Store', '__MACOSX/*'], {
  cwd: distDir,
  stdio: 'inherit',
});

const sizeKb = (fs.statSync(zipPath).size / 1024).toFixed(1);
console.log(
  `\nPacked ${firefox ? 'Firefox Add-ons' : 'Chrome Web Store'} archive: ${zipPath} (${sizeKb} KB)`,
);
