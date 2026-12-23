// SPDX-FileCopyrightText: 2026 Judas Desloria
// SPDX-License-Identifier: MIT

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  clearRightSidebarBg,
  DEFAULT_SETTINGS,
  getRightSidebarBg,
  getSettings,
  saveRightSidebarBg,
  saveSettings,
  subscribeSettings,
} from '../../src/shared/settings';
import { createRouteGuard, isMessagesRoute, ROUTE_BRIDGE_EVENT } from '../../src/core/routeGuard';

type ChangeListener = (
  changes: Record<string, { oldValue?: unknown; newValue?: unknown }>,
  areaName: string,
) => void;

function mockChromeStorage() {
  const store: Record<string, unknown> = {};
  const listeners = new Set<ChangeListener>();
  vi.stubGlobal('chrome', {
    storage: {
      local: {
        async get(key?: string) {
          if (!key) return { ...store };
          return key in store ? { [key]: store[key] } : {};
        },
        async set(items: Record<string, unknown>) {
          const changes: Record<string, { oldValue?: unknown; newValue?: unknown }> = {};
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
  });
}

describe('shared/settings & core/routeGuard', () => {
  beforeEach(() => {
    mockChromeStorage();
    window.history.replaceState({}, '', '/');
  });

  afterEach(() => {
    window.history.replaceState({}, '', '/');
  });

  it('merges partial settings updates and notifies subscribers', async () => {
    expect(await getSettings()).toEqual(DEFAULT_SETTINGS);

    const seen: string[] = [];
    const unsub = subscribeSettings((s) => seen.push(s.hoverIntensity));

    await saveSettings({ hoverIntensity: 'snappy', sidebarAnimation: false });
    const next = await getSettings();
    expect(next.hoverIntensity).toBe('snappy');
    expect(next.sidebarAnimation).toBe(false);
    expect(next.enabled).toBe(true);
    expect(seen).toEqual(['snappy']);

    unsub();
  });

  it('keeps every change when saves overlap', async () => {
    await Promise.all([
      saveSettings({ skin: 'oled' }),
      saveSettings({ likeConfirm: false }),
      saveSettings({ readingWidth: 'compact' }),
    ]);

    expect(await getSettings()).toMatchObject({
      skin: 'oled',
      likeConfirm: false,
      readingWidth: 'compact',
    });
  });

  it('does not overwrite stored settings with defaults when reading them fails once', async () => {
    await saveSettings({ skin: 'oled', likeConfirm: false });

    vi.spyOn(chrome.storage.local, 'get').mockRejectedValueOnce(new Error('read failed') as never);
    await saveSettings({ readingWidth: 'compact' });
    expect(await getSettings()).toMatchObject({ skin: 'oled', likeConfirm: false });

    // The failure does not block later saves
    await saveSettings({ readingWidth: 'compact' });
    expect(await getSettings()).toMatchObject({ skin: 'oled', readingWidth: 'compact' });
  });

  it('matches /messages* and /messenger_media* routes without flashing off on media lightbox, and reacts to MAIN-world bridge', () => {
    expect(isMessagesRoute('/messages')).toBe(true);
    expect(isMessagesRoute('/messages/t/8024955687557313/')).toBe(true);
    expect(isMessagesRoute('/messages/e2ee/t/12345')).toBe(true);
    expect(isMessagesRoute('/messenger_media')).toBe(true);
    expect(isMessagesRoute('/messenger_media/')).toBe(true);
    expect(isMessagesRoute('/messenger_video/123')).toBe(true);
    expect(isMessagesRoute('/')).toBe(false);
    expect(isMessagesRoute('/messages_other')).toBe(false);

    const onEnter = vi.fn();
    const onLeave = vi.fn();
    const onRouteChange = vi.fn();
    const guard = createRouteGuard({ onEnter, onLeave, onRouteChange }, 0);
    guard.start();

    window.history.pushState({}, '', '/messages/t/8024955687557313/');
    expect(guard.isActive()).toBe(true);
    expect(onEnter).toHaveBeenCalledWith('/messages/t/8024955687557313/');

    // Opening a Messenger photo navigates to /messenger_media -> MUST stay active with zero onLeave flash!
    window.history.pushState({}, '', '/messenger_media/?attachment_id=999');
    expect(guard.isActive()).toBe(true);
    expect(onLeave).not.toHaveBeenCalled();
    expect(onRouteChange).toHaveBeenCalledWith('/messenger_media/');

    // Closing photo returns to /messages/t/... -> still active, no remount
    window.history.pushState({}, '', '/messages/t/8024955687557313/');
    expect(guard.isActive()).toBe(true);
    expect(onLeave).not.toHaveBeenCalled();
    expect(onEnter).toHaveBeenCalledTimes(1);

    window.history.pushState({}, '', '/');
    window.dispatchEvent(new CustomEvent(ROUTE_BRIDGE_EVENT));
    expect(guard.isActive()).toBe(false);
    expect(onLeave).toHaveBeenCalledTimes(1);

    guard.stop();
  });

  it('fails gracefully without throwing when Chrome invalidates the extension context on reload', async () => {
    vi.stubGlobal('chrome', {
      storage: {
        local: {
          async get() {
            throw new Error('Extension context invalidated.');
          },
          async set() {
            throw new Error('Extension context invalidated.');
          },
          async remove() {
            throw new Error('Extension context invalidated.');
          },
        },
        onChanged: {
          addListener() {
            throw new Error('Extension context invalidated.');
          },
          removeListener() {
            throw new Error('Extension context invalidated.');
          },
        },
      },
    });

    expect(await getSettings()).toEqual(DEFAULT_SETTINGS);
    expect(await saveSettings({ skin: 'oled' })).toEqual({ ...DEFAULT_SETTINGS, skin: 'oled' });
    expect(await getRightSidebarBg()).toBeNull();
    await expect(
      saveRightSidebarBg({ dataUrl: 'data:image/png;base64,AA==', dimOpacity: 0.4 }),
    ).resolves.toBeUndefined();
    await expect(clearRightSidebarBg()).resolves.toBeUndefined();
    expect(() => subscribeSettings(() => {})()).not.toThrow();
  });
});
