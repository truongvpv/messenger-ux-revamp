// SPDX-FileCopyrightText: 2026 Judas Desloria
// SPDX-License-Identifier: MIT

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';
import { toFirefoxManifest } from './firefox-manifest.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const firefox = process.argv.includes('--firefox');
const distDir = path.join(rootDir, firefox ? 'dist-firefox' : 'dist');

// `/*!` keeps the minifier from dropping it, so every built bundle still names its author.
const BANNER_START = '/*! Messenger UX Revamp | (c) 2026 Judas Desloria';
const SOURCE_URL = 'https://github.com/truongvpv/messenger-ux-revamp';
const BANNER = `${BANNER_START} | MIT | ${SOURCE_URL} */`;
// The page that runs the model also carries the background-removal library, which has its own license.
const MODEL_HOST_BANNER = `${BANNER_START} | MIT, bundles @imgly/background-removal (AGPL-3.0) | ${SOURCE_URL} */`;

/**
 * The background-removal library builds array accessors with `new Function`, which an extension
 * page's script policy forbids. It only needs the few things src/bgremoval/ndarray.ts does, so that
 * stands in for the package. The version is pinned, and the build stops if the library changes shape.
 */
function pureNdarray() {
  const replacement = path.join(rootDir, 'src/bgremoval/ndarray.ts');
  const call = '__toESM(require_ndarray())';
  return {
    name: 'mui-pure-ndarray',
    transform(code, id) {
      if (!id.includes('@imgly/background-removal') || !code.includes(call)) return null;
      const uses = code.split(call).length - 1;
      if (uses !== 4) {
        throw new Error(
          `Expected 4 uses of ndarray in the background-removal library, found ${uses}`,
        );
      }
      return `import { ndarray as __muiNdarray } from ${JSON.stringify(replacement)};\n${code.replaceAll(call, '{ default: __muiNdarray }')}`;
    },
  };
}

/**
 * The background-removal library carries a copy of lodash, which falls back to
 * `Function("return this")` to find the global object. It never gets that far here, but the store's
 * checker reads it as eval.
 */
function plainGlobal() {
  return {
    name: 'mui-plain-global',
    transform(code, id) {
      if (!id.includes('@imgly/background-removal')) return null;
      return code.replace(/Function\((['"])return this\1\)\(\)/g, 'globalThis');
    },
  };
}

/**
 * resources.json for the background-removal library: where it finds the model. The pieces of the
 * model are downloaded from the library's own host the first time they are needed (see
 * src/bgremoval/modelStore.ts). The two onnxruntime files it also lists are shipped in ort/ and
 * its copies of them are never used, so they point at an empty file.
 */
function writeModelResources() {
  const model = JSON.parse(fs.readFileSync(path.join(rootDir, 'src/bgremoval/model.json'), 'utf8'));
  const empty = { hash: 'empty', name: 'empty.bin', offsets: [0, 0] };
  const resources = {
    '/onnxruntime-web/ort-wasm-simd-threaded.wasm': {
      size: 0,
      mime: 'application/wasm',
      chunks: [empty],
    },
    '/onnxruntime-web/ort-wasm-simd-threaded.mjs': {
      size: 0,
      mime: 'text/javascript',
      chunks: [empty],
    },
    [model.key]: {
      size: model.size,
      mime: model.mime,
      chunks: model.chunks.map((c) => ({
        hash: c.hash,
        name: new URL(c.hash, model.base).toString(),
        offsets: c.offsets,
      })),
    },
  };
  const dir = path.join(distDir, 'bg');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'resources.json'), JSON.stringify(resources));
  fs.writeFileSync(path.join(dir, 'empty.bin'), '');
}

/** An ES module that carries the background-removal library and onnxruntime. */
async function buildModelHost(name, entry) {
  await build({
    configFile: false,
    root: rootDir,
    plugins: [pureNdarray(), plainGlobal()],
    resolve: {
      // The library asks for onnxruntime-web (and its WebGPU build). Both become the plain
      // WebAssembly build that keeps its worker and .wasm in separate files, which the extension
      // ships and a blob URL is never needed for.
      alias: [
        {
          find: /^onnxruntime-web(\/webgpu|\/wasm)?$/,
          replacement: path.join(rootDir, 'node_modules/onnxruntime-web/dist/ort.wasm.min.mjs'),
        },
      ],
    },
    build: {
      outDir: distDir,
      emptyOutDir: false,
      target: 'es2022',
      rollupOptions: {
        input: { [name]: path.join(rootDir, entry) },
        output: {
          format: 'es',
          banner: MODEL_HOST_BANNER,
          inlineDynamicImports: true,
          entryFileNames: `${name}.js`,
        },
      },
    },
  });
}

async function buildExtension() {
  fs.rmSync(distDir, { recursive: true, force: true });
  fs.mkdirSync(distDir, { recursive: true });

  // 1. Chrome's background service worker (Firefox's background page is built in step 4)
  if (!firefox) {
    await build({
      configFile: false,
      root: rootDir,
      build: {
        outDir: distDir,
        emptyOutDir: false,
        lib: {
          entry: path.join(rootDir, 'src/background/index.ts'),
          name: 'MessengerUIPlusBackground',
          formats: ['iife'],
          fileName: () => 'background.js',
        },
        rollupOptions: { output: { extend: true, banner: BANNER } },
      },
    });
  }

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
      rollupOptions: { output: { extend: true, banner: BANNER } },
    },
  });

  // 3. Main isolated content script (document_end) + Shadow DOM settings modal
  await build({
    configFile: false,
    root: rootDir,
    esbuild: {
      jsx: 'automatic',
      jsxImportSource: 'preact',
    },
    build: {
      outDir: distDir,
      emptyOutDir: false,
      lib: {
        entry: path.join(rootDir, 'src/content/index.ts'),
        name: 'MessengerUIPlusContent',
        formats: ['iife'],
        fileName: () => 'content.js',
      },
      rollupOptions: { output: { extend: true, banner: BANNER } },
    },
  });

  // 4. The page that runs the background-removal model (WebAssembly, so not in the tab): an
  // offscreen page in Chrome, the background page itself in Firefox
  if (firefox) {
    await buildModelHost('background', 'src/background/firefox.ts');
  } else {
    await buildModelHost('offscreen', 'src/bgremoval/offscreen.ts');
    fs.copyFileSync(
      path.join(rootDir, 'public/offscreen.html'),
      path.join(distDir, 'offscreen.html'),
    );
  }
  const ortDist = path.join(rootDir, 'node_modules/onnxruntime-web/dist');
  fs.mkdirSync(path.join(distDir, 'ort'), { recursive: true });
  for (const file of ['ort-wasm-simd-threaded.mjs', 'ort-wasm-simd-threaded.wasm']) {
    fs.copyFileSync(path.join(ortDist, file), path.join(distDir, 'ort', file));
  }
  writeModelResources();

  // 5. Copy manifest + icons
  // Vite copies all of public/ along; Firefox has no offscreen page to open
  if (firefox) fs.rmSync(path.join(distDir, 'offscreen.html'), { force: true });
  const chromeManifest = JSON.parse(
    fs.readFileSync(path.join(rootDir, 'public/manifest.json'), 'utf8'),
  );
  const manifest = firefox ? toFirefoxManifest(chromeManifest) : chromeManifest;
  fs.writeFileSync(path.join(distDir, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  fs.cpSync(path.join(rootDir, 'public/icons'), path.join(distDir, 'icons'), {
    recursive: true,
  });

  const requiredFiles = [
    ...(firefox
      ? manifest.background.scripts
      : [manifest.background.service_worker, 'offscreen.html', 'offscreen.js']),
    'ort/ort-wasm-simd-threaded.wasm',
    'ort/ort-wasm-simd-threaded.mjs',
    'bg/resources.json',
    ...Object.values(manifest.icons),
    ...manifest.content_scripts.flatMap((cs) => cs.js),
  ].filter(Boolean);
  for (const rel of requiredFiles) {
    if (!fs.existsSync(path.join(distDir, rel))) {
      throw new Error(`Missing extension asset: ${rel}`);
    }
  }

  const bundles = ['background.js', 'route-bridge.js', 'content.js'];
  if (!firefox) bundles.push('offscreen.js');
  for (const file of bundles) {
    if (!fs.readFileSync(path.join(distDir, file), 'utf8').startsWith(BANNER_START)) {
      throw new Error(`Missing author banner: ${file}`);
    }
  }

  console.log(
    `\nBuilt Messenger UX Revamp extension to ${path.basename(distDir)}/:`,
    requiredFiles,
  );
}

buildExtension().catch((err) => {
  console.error(err);
  process.exit(1);
});
