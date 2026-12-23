// SPDX-FileCopyrightText: 2026 Judas Desloria
// SPDX-License-Identifier: MIT

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { DEFAULT_SETTINGS, getSettings, saveSettings } from '../../src/shared/settings';

function mockChromeStorage(initial: Record<string, unknown> = {}) {
  const store: Record<string, unknown> = { ...initial };
  vi.stubGlobal('chrome', {
    storage: {
      local: {
        async get(key?: string) {
          if (!key) return { ...store };
          return key in store ? { [key]: store[key] } : {};
        },
        async set(items: Record<string, unknown>) {
          Object.assign(store, items);
        },
      },
    },
  });
}

describe('shared/settings: privacy auto mode', () => {
  beforeEach(() => {
    mockChromeStorage();
  });

  it('defaults to blurring on focus loss and after 120 idle seconds', () => {
    expect(DEFAULT_SETTINGS.privacyMode).toBe('off');
    expect(DEFAULT_SETTINGS.privacyBlurOnFocusLoss).toBe(true);
    expect(DEFAULT_SETTINGS.privacyIdleSeconds).toBe(120);
  });

  it('stores the auto mode together with its two options', async () => {
    await saveSettings({
      privacyMode: 'auto',
      privacyBlurOnFocusLoss: false,
      privacyIdleSeconds: 45,
    });
    expect(await getSettings()).toMatchObject({
      privacyMode: 'auto',
      privacyBlurOnFocusLoss: false,
      privacyIdleSeconds: 45,
    });
  });

  it('keeps idle seconds between 0 and 3600 and rounds them to whole seconds', async () => {
    await saveSettings({ privacyIdleSeconds: 99999 });
    expect((await getSettings()).privacyIdleSeconds).toBe(3600);

    await saveSettings({ privacyIdleSeconds: -5 });
    expect((await getSettings()).privacyIdleSeconds).toBe(0);

    await saveSettings({ privacyIdleSeconds: 2.6 });
    expect((await getSettings()).privacyIdleSeconds).toBe(3);
  });

  it('falls back to the defaults for stored values it does not recognise', async () => {
    mockChromeStorage({
      mui_plus_settings: {
        privacyMode: 'sometimes',
        privacyBlurOnFocusLoss: 'yes',
        privacyIdleSeconds: 'soon',
      },
    });
    expect(await getSettings()).toMatchObject({
      privacyMode: 'off',
      privacyBlurOnFocusLoss: true,
      privacyIdleSeconds: 120,
    });
  });

  it('still reads the off and on modes saved by earlier versions', async () => {
    mockChromeStorage({ mui_plus_settings: { privacyMode: 'on' } });
    expect((await getSettings()).privacyMode).toBe('on');
  });
});
