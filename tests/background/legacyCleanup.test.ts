// SPDX-FileCopyrightText: 2026 Judas Desloria
// SPDX-License-Identifier: MIT

import { afterEach, describe, expect, it, vi } from 'vitest';

describe('background: data left by older versions', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it('deletes the stored conversation name on update and keeps everything else', async () => {
    const store: Record<string, unknown> = {
      mui_plus_status: { activeConversationName: 'Phạm Hiếu' },
      mui_plus_settings: { skin: 'oled' },
    };
    const onInstalled: Array<() => void> = [];
    vi.stubGlobal('chrome', {
      action: { onClicked: { addListener: vi.fn() } },
      runtime: {
        onMessage: { addListener: vi.fn() },
        onInstalled: { addListener: (fn: () => void) => onInstalled.push(fn) },
      },
      storage: {
        local: {
          async remove(key: string) {
            delete store[key];
          },
        },
      },
    });

    await import('../../src/background/index');
    onInstalled.forEach((fn) => fn());

    await vi.waitFor(() => expect(store).toEqual({ mui_plus_settings: { skin: 'oled' } }));
  });
});
