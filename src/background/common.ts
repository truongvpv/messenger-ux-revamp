// SPDX-FileCopyrightText: 2026 Judas Desloria
// SPDX-License-Identifier: MIT

import { MSG_BG_ENSURE } from '../bgremoval/shared';
import {
  MSG_OPEN_MESSAGES_TAB,
  MSG_TOGGLE_SETTINGS_MODAL,
  PENDING_SETTINGS_OPEN_KEY,
} from '../shared/messages';

const MESSENGER_URL = 'https://www.facebook.com/messages/';

async function openMessengerWithSettings(): Promise<void> {
  try {
    await chrome.storage.local.set({ [PENDING_SETTINGS_OPEN_KEY]: Date.now() });
  } catch {
    // Ignore storage write errors and still open Messenger
  }
  await chrome.tabs.create({ url: MESSENGER_URL });
}

// Versions up to 1.1.0 saved the open conversation's name under this key. Nothing reads or writes it now.
const LEGACY_STATUS_KEY = 'mui_plus_status';

/**
 * What the background does in every browser. `ensureRemover` makes sure whatever runs the
 * background-removal model is there.
 */
export function registerBackground(ensureRemover: () => Promise<void>): void {
  chrome.runtime.onInstalled.addListener(() => {
    void chrome.storage.local.remove(LEGACY_STATUS_KEY).catch(() => undefined);
  });

  chrome.action.onClicked.addListener((tab) => {
    void (async () => {
      if (typeof tab.id === 'number') {
        try {
          const res = (await chrome.tabs.sendMessage(tab.id, {
            type: MSG_TOGGLE_SETTINGS_MODAL,
          })) as { ok?: boolean } | undefined;
          if (res?.ok) return;
        } catch {
          // Tab is not facebook.com/* or content script is not injected yet
        }
      }
      await openMessengerWithSettings();
    })();
  });

  chrome.runtime.onMessage.addListener((message: unknown, _sender, sendResponse) => {
    if (
      typeof message === 'object' &&
      message !== null &&
      (message as { type?: unknown }).type === MSG_BG_ENSURE
    ) {
      ensureRemover()
        .then(() => sendResponse({ ok: true }))
        .catch(() => sendResponse({ ok: false }));
      return true;
    }
    if (
      typeof message === 'object' &&
      message !== null &&
      (message as { type?: unknown }).type === MSG_OPEN_MESSAGES_TAB
    ) {
      void chrome.tabs
        .create({ url: MESSENGER_URL })
        .then(() => sendResponse({ ok: true }))
        .catch(() => sendResponse({ ok: false }));
      return true;
    }
    return false;
  });
}
