// SPDX-FileCopyrightText: 2026 Judas Desloria
// SPDX-License-Identifier: MIT

import * as ort from 'onnxruntime-web';
import { removeBackground } from '@imgly/background-removal';
import model from './model.json';
import { blobToBase64, fromBase64 } from './base64';
import { createCacheStore } from './modelStore';
import { BackgroundRemovalError, createRunner, type RemoveBackground } from './runner';
import { BG_PORT_NAME, type BgEvent, type BgRequest, type ModelManifest } from './shared';

/**
 * Runs the background-removal model and answers the Messenger tab. It has to live in an extension
 * page, which may compile WebAssembly and start a worker where Facebook's own page may not: the
 * offscreen page in Chrome, the background page in Firefox.
 */

const MODEL_CACHE = 'mui-bg-model-v1';
/** Without work for this long, the host may close and give the model's memory back. */
const IDLE_CLOSE_MS = 120_000;

/** Call once, at the top level of the page: a connection must find its listener. */
export function serveBackgroundRemoval(onIdle?: () => void): void {
  // The library hands onnxruntime blob URLs for its WebAssembly files, which an extension page's
  // script policy refuses. These two files are shipped inside the extension (see the build script),
  // so their addresses are pinned and the library's own are ignored.
  const ortBase = chrome.runtime.getURL('ort/');
  Object.defineProperty(ort.env.wasm, 'wasmPaths', {
    configurable: true,
    get: () => ({
      mjs: `${ortBase}ort-wasm-simd-threaded.mjs`,
      wasm: `${ortBase}ort-wasm-simd-threaded.wasm`,
    }),
    set: () => undefined,
  });

  const realFetch = globalThis.fetch.bind(globalThis);
  const runner = createRunner({
    store: createCacheStore(MODEL_CACHE),
    manifest: model as ModelManifest,
    fetchFn: realFetch,
    removeBackground: removeBackground as unknown as RemoveBackground,
    publicPath: chrome.runtime.getURL('bg/'),
  });
  globalThis.fetch = runner.modelFetch;

  let idleTimer: ReturnType<typeof setTimeout> | null = null;
  const armIdleClose = (): void => {
    if (!onIdle) return;
    if (idleTimer !== null) clearTimeout(idleTimer);
    idleTimer = setTimeout(onIdle, IDLE_CLOSE_MS);
  };

  chrome.runtime.onConnect.addListener((port) => {
    if (port.name !== BG_PORT_NAME || port.sender?.id !== chrome.runtime.id) return;
    const send = (event: BgEvent): void => {
      try {
        port.postMessage(event);
      } catch {
        // the tab went away
      }
    };

    port.onMessage.addListener((request: BgRequest) => {
      armIdleClose();
      if (request.op === 'ping') return;
      void (async () => {
        try {
          if (request.op === 'status') {
            send({ type: 'status', cached: await runner.isReady() });
            return;
          }
          const result = await runner.run(fromBase64(request.image, 'image/png'), {
            download: request.download,
            onProgress: (p) => send({ type: 'progress', ...p }),
          });
          send({ type: 'done', image: await blobToBase64(result) });
        } catch (error) {
          const failure =
            error instanceof BackgroundRemovalError
              ? error
              : new BackgroundRemovalError('failed', String(error));
          send({ type: 'error', code: failure.code, message: failure.message });
        } finally {
          armIdleClose();
        }
      })();
    });
  });

  armIdleClose();
}
