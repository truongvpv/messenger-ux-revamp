// SPDX-FileCopyrightText: 2026 Judas Desloria
// SPDX-License-Identifier: MIT

import { registerBackground } from './common';

/** Chrome's service worker. The model cannot run here, so it gets an offscreen page. */

let offscreenPending: Promise<void> | null = null;

/** Makes sure the page that runs the background-removal model exists. */
function ensureOffscreen(): Promise<void> {
  offscreenPending ??= (async () => {
    const open = await chrome.runtime.getContexts({
      contextTypes: [chrome.runtime.ContextType.OFFSCREEN_DOCUMENT],
    });
    if (open.length > 0) return;
    await chrome.offscreen.createDocument({
      url: 'offscreen.html',
      reasons: [chrome.offscreen.Reason.WORKERS],
      justification: 'Runs the background-removal model for custom stickers (WebAssembly)',
    });
  })().finally(() => {
    offscreenPending = null;
  });
  return offscreenPending;
}

registerBackground(ensureOffscreen);
