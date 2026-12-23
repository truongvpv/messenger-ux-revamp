// SPDX-FileCopyrightText: 2026 Judas Desloria
// SPDX-License-Identifier: MIT

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  DEFAULT_SETTINGS,
  getDefaultSettings,
  getSettings,
  isSidebarSlideEnabled,
  prefersReducedMotion,
  saveSettings,
} from '../../src/shared/settings';
import { POLISH_STYLES } from '../../src/polish/polishStyles';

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
  return store;
}

function setReducedMotion(reduce: boolean) {
  vi.stubGlobal(
    'matchMedia',
    vi.fn((query: string) => ({
      matches: reduce && query === '(prefers-reduced-motion: reduce)',
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  );
}

const MOTION_OFF = { chatRowHover: false, chatRowPress: false, moreAnimation: false };

describe('shared/settings: motion defaults follow the system reduced-motion setting', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('keeps hover motion, tactile press and more animation on when the system asks for nothing', async () => {
    mockChromeStorage();
    setReducedMotion(false);
    expect(prefersReducedMotion()).toBe(false);
    expect(getDefaultSettings()).toEqual(DEFAULT_SETTINGS);
    expect(await getSettings()).toMatchObject({
      chatRowHover: true,
      chatRowPress: true,
      moreAnimation: true,
    });
  });

  it('starts a fresh install with all three off under reduced motion and changes nothing else', async () => {
    mockChromeStorage();
    setReducedMotion(true);
    expect(prefersReducedMotion()).toBe(true);
    expect(await getSettings()).toEqual({ ...DEFAULT_SETTINGS, ...MOTION_OFF });
    expect(getDefaultSettings()).toEqual({ ...DEFAULT_SETTINGS, ...MOTION_OFF });
  });

  it('treats a missing matchMedia (service worker, old test env) as no reduced motion', () => {
    vi.stubGlobal('matchMedia', undefined);
    expect(prefersReducedMotion()).toBe(false);
  });

  it('migrates settings saved before the switch existed: hover and press were never a real choice', async () => {
    mockChromeStorage({
      mui_plus_settings: { skin: 'oled', chatRowHover: true, chatRowPress: true },
    });

    setReducedMotion(true);
    expect(await getSettings()).toMatchObject({ skin: 'oled', ...MOTION_OFF });

    setReducedMotion(false);
    expect(await getSettings()).toMatchObject({
      skin: 'oled',
      chatRowHover: true,
      chatRowPress: true,
      moreAnimation: true,
    });
  });

  it('keeps an explicit choice once the moreAnimation key is stored', async () => {
    mockChromeStorage({
      mui_plus_settings: { moreAnimation: true, chatRowHover: true, chatRowPress: false },
    });
    setReducedMotion(true);
    expect(await getSettings()).toMatchObject({
      moreAnimation: true,
      chatRowHover: true,
      chatRowPress: false,
    });
  });

  it('lets a legacy user opt in and remembers it', async () => {
    mockChromeStorage({ mui_plus_settings: { chatRowHover: true, chatRowPress: true } });
    setReducedMotion(true);

    const saved = await saveSettings({ chatRowHover: true });
    expect(saved).toMatchObject({ chatRowHover: true, chatRowPress: false, moreAnimation: false });
    expect(await getSettings()).toMatchObject({ chatRowHover: true, chatRowPress: false });
  });

  it('freezes the defaults when settings are first saved instead of re-reading the system live', async () => {
    mockChromeStorage();
    setReducedMotion(true);
    await saveSettings({ skin: 'oled' });

    setReducedMotion(false);
    expect(await getSettings()).toMatchObject({ skin: 'oled', ...MOTION_OFF });
  });

  it('falls back to the reduced-motion defaults when storage is unavailable', async () => {
    vi.stubGlobal('chrome', undefined);
    setReducedMotion(true);
    expect(await getSettings()).toEqual({ ...DEFAULT_SETTINGS, ...MOTION_OFF });
  });
});

describe('shared/settings: isSidebarSlideEnabled', () => {
  it('needs both the right sidebar slide switch and the master animation switch', () => {
    expect(isSidebarSlideEnabled({ sidebarAnimation: true, moreAnimation: true })).toBe(true);
    expect(isSidebarSlideEnabled({ sidebarAnimation: true, moreAnimation: false })).toBe(false);
    expect(isSidebarSlideEnabled({ sidebarAnimation: false, moreAnimation: true })).toBe(false);
    expect(isSidebarSlideEnabled({ sidebarAnimation: false, moreAnimation: false })).toBe(false);
  });
});

describe('polish styles: "More animation" off', () => {
  const PREFIX = 'html[data-mui-plus="on"][data-mui-more-anim="off"]';
  let block = '';

  beforeEach(() => {
    const start = POLISH_STYLES.indexOf(`${PREFIX} [data-mui-left-column="true"],`);
    expect(start).toBeGreaterThan(-1);
    block = POLISH_STYLES.slice(start);
  });

  it('no longer carries the OS-level media query that overrode the user once they opted in', () => {
    expect(POLISH_STYLES).not.toContain('prefers-reduced-motion');
  });

  it('turns off transitions and animations for the left rail, menus, tooltips and the image viewer', () => {
    expect(block).toMatch(/transition: none !important;\s+animation: none !important;/);
    for (const selector of [
      '[data-mui-left-column="true"]',
      '[data-mui-left-surface="true"]::before',
      '[data-mui-chats-heading="true"]',
      '[data-mui-left-search-wrap="true"] input',
      '[data-mui-topbar="auto-hide"] [role="banner"]',
      '#mui-rail-tooltip',
      '#mui-like-confirm-pill',
      '#mui-privacy-toast',
      '[role="menu"]',
      '[data-mui-popover-ghost="true"]',
      // The native /messenger_media photo gets its transform transition inline from JS
      '[data-mui-lightbox-img="true"]',
      '#mui-media-controls .mui-ml-btn',
    ]) {
      expect(block, selector).toContain(selector);
    }
  });

  it('leaves hover motion and tactile press to their own switches', () => {
    expect(block).not.toContain('data-mui-chat-card');
    expect(block).not.toContain('data-mui-info-btn');
    expect(block).not.toContain('data-mui-rs-item');
    expect(block).not.toContain('data-mui-hover');
    expect(block).not.toContain('data-mui-press');
  });
});
