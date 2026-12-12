import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const distDir = path.join(rootDir, 'dist');

async function buildExtension() {
  fs.rmSync(distDir, { recursive: true, force: true });
  fs.mkdirSync(distDir, { recursive: true });

  // 1. Popup UI
  await build({
    configFile: false,
    root: path.join(rootDir, 'src/popup'),
    base: './',
    esbuild: {
      jsx: 'automatic',
      jsxImportSource: 'preact',
    },
    build: {
      outDir: distDir,
      emptyOutDir: false,
      rollupOptions: {
        input: path.join(rootDir, 'src/popup/popup.html'),
      },
    },
  });

  // 2. MAIN-world SPA route bridge (document_start)
  await build({
    configFile: false,
    root: rootDir,
    build: {
      outDir: distDir,
      emptyOutDir: false,
      lib: {
        entry: path.join(rootDir, 'src/content/routeBridgeMain.ts'),
        name: 'MessengerUIPlusRouteBridge',
        formats: ['iife'],
        fileName: () => 'route-bridge.js',
      },
      rollupOptions: { output: { extend: true } },
    },
  });

  // 3. Main isolated content script (document_idle)
  await build({
    configFile: false,
    root: rootDir,
    build: {
      outDir: distDir,
      emptyOutDir: false,
      lib: {
        entry: path.join(rootDir, 'src/content/index.ts'),
        name: 'MessengerUIPlusContent',
        formats: ['iife'],
        fileName: () => 'content.js',
      },
      rollupOptions: { output: { extend: true } },
    },
  });

  // 4. Copy manifest + icons
  fs.copyFileSync(
    path.join(rootDir, 'public/manifest.json'),
    path.join(distDir, 'manifest.json'),
  );
  fs.cpSync(path.join(rootDir, 'public/icons'), path.join(distDir, 'icons'), {
    recursive: true,
  });

  const manifest = JSON.parse(fs.readFileSync(path.join(distDir, 'manifest.json'), 'utf8'));
  const requiredFiles = [
    manifest.action.default_popup,
    ...Object.values(manifest.icons),
    ...manifest.content_scripts.flatMap((cs) => cs.js),
  ];
  for (const rel of requiredFiles) {
    if (!fs.existsSync(path.join(distDir, rel))) {
      throw new Error(`Missing extension asset: ${rel}`);
    }
  }

  console.log('\nBuilt Messenger UX Revamp extension to dist/:', requiredFiles);
}

buildExtension().catch((err) => {
  console.error(err);
  process.exit(1);
});
