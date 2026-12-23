// SPDX-FileCopyrightText: 2026 Judas Desloria
// SPDX-License-Identifier: MIT

/**
 * Lets a custom picture go out as a real sticker in end-to-end encrypted chats.
 *
 * Messenger sends a sticker there as a file: it downloads the sticker's picture with
 * `window.fetch(url, {})` and sends those bytes as an attachment of type sticker. So when the
 * extension "taps" a native sticker for the user, this bridge answers that one download with the
 * user's own picture instead. Nothing is sent to Facebook except what Messenger's own code sends.
 *
 * Two halves talk over window.postMessage because the page's `fetch` lives in the MAIN world and the
 * content script in an isolated one:
 *   - `installStickerBridge` runs in the MAIN world (route-bridge.js).
 *   - `armStickerSwap` runs in the content script.
 */

import { createFileTransfer, createPasteEvent } from './pasteEvent';

export const STICKER_BRIDGE_TAG = 'mui-plus:sticker';

type BridgeType = 'arm' | 'armed' | 'swapped' | 'disarm' | 'paste' | 'pasted';

/** Marks the composer a paste is meant for: an element cannot go through postMessage. */
export const PASTE_TARGET_ATTR = 'data-mui-paste-target';

interface BridgeMessage {
  [STICKER_BRIDGE_TAG]: true;
  type: BridgeType;
  id: string;
  ok?: boolean;
  blob?: Blob;
}

type Win = Window & typeof globalThis;

/** How long an armed swap waits for Messenger's download before it gives up. */
export const ARM_LIFETIME_MS = 6000;

const INSTALLED = '__muiPlusStickerBridgeInstalled';

function readMessage(event: MessageEvent, win: Win): BridgeMessage | null {
  if (event.source !== win) return null;
  const data = event.data as Partial<BridgeMessage> | null;
  if (!data || typeof data !== 'object' || data[STICKER_BRIDGE_TAG] !== true) return null;
  if (typeof data.type !== 'string' || typeof data.id !== 'string') return null;
  return data as BridgeMessage;
}

function send(win: Win, message: Omit<BridgeMessage, typeof STICKER_BRIDGE_TAG>): void {
  win.postMessage({ [STICKER_BRIDGE_TAG]: true, ...message }, win.location.origin);
}

/**
 * Messenger only sends the picture's bytes when its "receiver fetches the sticker by id" switch is
 * off. With it on, the other side would download the original sticker, so swapping is pointless.
 */
function canSwap(win: Win): boolean {
  try {
    const req = (win as unknown as { require?: (name: string) => unknown }).require;
    if (typeof req !== 'function') return false;
    const gkx = req('gkx');
    return typeof gkx === 'function' && (gkx as (id: string) => unknown)('8057') === false;
  } catch {
    return false;
  }
}

function isStickerDownload(input: unknown, init: unknown, argc: number): URL | null {
  // Messenger's own call is `window.fetch(url, {})`: a string URL and an empty options object.
  if (argc !== 2 || typeof input !== 'string') return null;
  if (!init || typeof init !== 'object' || Object.keys(init).length !== 0) return null;
  try {
    const url = new URL(input);
    return url.hostname.endsWith('fbcdn.net') ? url : null;
  } catch {
    return null;
  }
}

/** MAIN world half. Safe to call twice. */
export function installStickerBridge(win: Win = window as Win): void {
  const flags = win as unknown as Record<string, unknown>;
  if (flags[INSTALLED]) return;
  flags[INSTALLED] = true;

  let armed: { id: string; blob: Blob; expiresAt: number } | null = null;
  const original = win.fetch;

  win.fetch = function patchedFetch(this: unknown, ...args: Parameters<typeof fetch>) {
    const pending = armed;
    if (pending && Date.now() <= pending.expiresAt) {
      const url = isStickerDownload(args[0], args[1], args.length);
      if (url) {
        armed = null; // one picture per arming
        send(win, { type: 'swapped', id: pending.id });
        return Promise.resolve(
          new Response(pending.blob, { headers: { 'content-type': pending.blob.type } }),
        );
      }
    }
    return original.apply(this, args);
  } as typeof fetch;

  win.addEventListener('message', (event) => {
    const message = readMessage(event, win);
    if (!message) return;
    if (message.type === 'arm' && message.blob instanceof Blob) {
      const ok = canSwap(win);
      armed = ok
        ? { id: message.id, blob: message.blob, expiresAt: Date.now() + ARM_LIFETIME_MS }
        : null;
      send(win, { type: 'armed', id: message.id, ok });
    } else if (message.type === 'paste' && message.blob instanceof Blob) {
      const target = win.document.querySelector(
        `[${PASTE_TARGET_ATTR}="${message.id.replace(/[^a-z0-9-]/g, '')}"]`,
      );
      const transfer = createFileTransfer(win, message.blob as File);
      const ok = Boolean(target && transfer);
      if (target && transfer) target.dispatchEvent(createPasteEvent(win, transfer));
      send(win, { type: 'pasted', id: message.id, ok });
    } else if (message.type === 'disarm' && armed?.id === message.id) {
      armed = null;
    }
  });
}

export interface StickerSwap {
  /** Resolves true once Messenger's download was answered with our picture, false on timeout. */
  swapped: Promise<boolean>;
  cancel: () => void;
}

export interface ArmOptions {
  /** How long to wait for the MAIN world to answer. */
  readyTimeoutMs?: number;
  /** How long to wait for Messenger's download after arming. */
  swapTimeoutMs?: number;
}

/**
 * Content script half: asks the MAIN world to answer Messenger's next sticker download with `blob`.
 * Resolves null when the swap is not possible here, so the caller can send a plain picture instead.
 */
export function armStickerSwap(
  win: Win,
  blob: Blob,
  options: ArmOptions = {},
): Promise<StickerSwap | null> {
  const readyTimeoutMs = options.readyTimeoutMs ?? 500;
  const swapTimeoutMs = options.swapTimeoutMs ?? 4000;
  const id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

  return new Promise((resolve) => {
    let swappedResolve: (value: boolean) => void = () => undefined;
    const swapped = new Promise<boolean>((r) => (swappedResolve = r));
    let swapTimer: ReturnType<typeof setTimeout> | null = null;
    let finished = false;

    const finish = (value: boolean): void => {
      if (finished) return;
      finished = true;
      if (swapTimer !== null) clearTimeout(swapTimer);
      win.removeEventListener('message', onMessage);
      swappedResolve(value);
    };

    const readyTimer = setTimeout(() => {
      win.removeEventListener('message', onMessage);
      resolve(null);
    }, readyTimeoutMs);

    function onMessage(event: MessageEvent): void {
      const message = readMessage(event, win);
      if (!message || message.id !== id) return;
      if (message.type === 'armed') {
        clearTimeout(readyTimer);
        if (!message.ok) {
          win.removeEventListener('message', onMessage);
          resolve(null);
          return;
        }
        swapTimer = setTimeout(() => finish(false), swapTimeoutMs);
        resolve({
          swapped,
          cancel: () => {
            send(win, { type: 'disarm', id });
            finish(false);
          },
        });
      } else if (message.type === 'swapped') {
        finish(true);
      }
    }

    win.addEventListener('message', onMessage);
    send(win, { type: 'arm', id, blob });
  });
}

/**
 * Content script half: has the MAIN world paste `file` into `target`. Resolves false when nothing
 * answered or the page could not do it.
 */
export function pasteThroughPage(
  win: Win,
  target: HTMLElement,
  file: File,
  timeoutMs = 1500,
): Promise<boolean> {
  const id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  target.setAttribute(PASTE_TARGET_ATTR, id);

  return new Promise((resolve) => {
    const finish = (ok: boolean): void => {
      clearTimeout(timer);
      win.removeEventListener('message', onMessage);
      target.removeAttribute(PASTE_TARGET_ATTR);
      resolve(ok);
    };
    const timer = setTimeout(() => finish(false), timeoutMs);
    function onMessage(event: MessageEvent): void {
      const message = readMessage(event, win);
      if (message?.id === id && message.type === 'pasted') finish(message.ok === true);
    }
    win.addEventListener('message', onMessage);
    send(win, { type: 'paste', id, blob: file });
  });
}
