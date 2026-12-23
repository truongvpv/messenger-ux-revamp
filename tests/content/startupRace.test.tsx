// SPDX-FileCopyrightText: 2026 Judas Desloria
// SPDX-License-Identifier: MIT

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPolishController } from '../../src/content/controller';
import { POLISH_STYLE_ID } from '../../src/polish/polishStyles';
import { STORAGE_KEYS } from '../../src/shared/settings';

type Changes = Record<string, { oldValue?: unknown; newValue?: unknown }>;
type ChangeListener = (changes: Changes, areaName: string) => void;

/** Storage whose first read answers late, with the data as it was when the read began. */
function installSlowStorage() {
  const store: Record<string, unknown> = {};
  const listeners = new Set<ChangeListener>();
  let release: () => void = () => {};
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  let reads = 0;

  vi.stubGlobal('chrome', {
    storage: {
      local: {
        async get(key: string) {
          const snapshot = key in store ? { [key]: store[key] } : {};
          reads += 1;
          await gate;
          return snapshot;
        },
        async set(items: Record<string, unknown>) {
          const changes: Changes = {};
          for (const [k, v] of Object.entries(items)) {
            changes[k] = { oldValue: store[k], newValue: v };
            store[k] = v;
          }
          for (const fn of listeners) fn(changes, 'local');
        },
      },
      onChanged: {
        addListener: (fn: ChangeListener) => listeners.add(fn),
        removeListener: (fn: ChangeListener) => listeners.delete(fn),
      },
    },
    tabs: { create: vi.fn() },
  });

  return {
    release,
    readsStarted: () => reads,
    save: (value: unknown) =>
      (chrome.storage.local.set as (items: Record<string, unknown>) => Promise<void>)({
        [STORAGE_KEYS.SETTINGS]: value,
      }),
  };
}

describe('content/controller: settings saved while the controller is starting', () => {
  beforeEach(() => {
    document.body.innerHTML = `
      <div role="navigation" aria-label="Chats">
        <div role="grid"><div role="row"><div><a href="/messages/t/1/"><span>Alice</span></a></div></div></div>
      </div>
      <div role="main"><div role="button" aria-label="Conversation information">i</div></div>
    `;
    document.documentElement.removeAttribute('data-mui-plus');
    document.documentElement.removeAttribute('data-mui-intensity');
    window.history.replaceState({}, '', '/messages/t/1/');
  });

  afterEach(() => {
    document.getElementById(POLISH_STYLE_ID)?.remove();
    window.history.replaceState({}, '', '/');
    vi.unstubAllGlobals();
  });

  it('keeps a setting that was saved after the first read began but before it answered', async () => {
    const storage = installSlowStorage();
    const ctrl = createPolishController(document);
    const started = ctrl.start();
    await vi.waitFor(() => expect(storage.readsStarted()).toBeGreaterThan(0));

    await storage.save({ hoverIntensity: 'snappy' });
    storage.release();
    await started;

    expect(document.documentElement.getAttribute('data-mui-intensity')).toBe('snappy');
    ctrl.stop();
  });
});
