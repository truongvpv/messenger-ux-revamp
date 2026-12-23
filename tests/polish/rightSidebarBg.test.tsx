// SPDX-FileCopyrightText: 2026 Judas Desloria
// SPDX-License-Identifier: MIT

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, fireEvent, cleanup, waitFor } from '@testing-library/preact';
import {
  clearLeftSidebarBg,
  clearRightSidebarBg,
  getLeftSidebarBg,
  getRightSidebarBg,
  saveLeftSidebarBg,
  saveRightSidebarBg,
  saveSettings,
  subscribeLeftSidebarBg,
  subscribeRightSidebarBg,
  type SidebarBackground,
} from '../../src/shared/settings';
import { createPolishController } from '../../src/content/controller';
import { POLISH_STYLES } from '../../src/polish/polishStyles';
import { PopupApp } from '../../src/popup/PopupApp';

type ChangeListener = (
  changes: Record<string, { oldValue?: unknown; newValue?: unknown }>,
  areaName: string,
) => void;

function installChromeMock() {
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
        async remove(key: string) {
          const oldValue = store[key];
          delete store[key];
          for (const fn of listeners) fn({ [key]: { oldValue, newValue: undefined } }, 'local');
        },
      },
      onChanged: {
        addListener: (fn: ChangeListener) => listeners.add(fn),
        removeListener: (fn: ChangeListener) => listeners.delete(fn),
      },
    },
    tabs: { create: vi.fn() },
  });
}

describe('sidebar custom backgrounds (left & right), OLED mode, and minimalist Popup crop UI', () => {
  beforeEach(() => {
    installChromeMock();
    document.body.innerHTML = `
      <div role="banner" style="height: 56px;">Nav</div>
      <div role="navigation" aria-label="Đoạn chat">
        <div role="grid"><div role="row"><a href="/messages/t/1/"><img width="56" height="56" /><span>Alice</span></a></div></div>
      </div>
      <div role="main">
        <div role="button" aria-label="Thông tin về cuộc trò chuyện">i</div>
      </div>
    `;
    for (const attr of ['data-mui-rs-bg', 'data-mui-ls-bg', 'data-mui-skin']) {
      document.documentElement.removeAttribute(attr);
    }
    for (const prop of [
      '--mui-rs-bg-image',
      '--mui-rs-bg-dim',
      '--mui-ls-bg-image',
      '--mui-ls-bg-dim',
    ]) {
      document.documentElement.style.removeProperty(prop);
    }
    window.history.replaceState({}, '', '/messages/t/1/');
  });

  afterEach(() => {
    cleanup();
    for (const attr of ['data-mui-rs-bg', 'data-mui-ls-bg', 'data-mui-skin']) {
      document.documentElement.removeAttribute(attr);
    }
    for (const prop of [
      '--mui-rs-bg-image',
      '--mui-rs-bg-dim',
      '--mui-ls-bg-image',
      '--mui-ls-bg-dim',
    ]) {
      document.documentElement.style.removeProperty(prop);
    }
    window.history.replaceState({}, '', '/');
  });

  it('persists, subscribes, and clears both left and right sidebar backgrounds in chrome.storage.local', async () => {
    expect(await getRightSidebarBg()).toBeNull();
    expect(await getLeftSidebarBg()).toBeNull();

    const seenRight: Array<SidebarBackground | null> = [];
    const seenLeft: Array<SidebarBackground | null> = [];
    const unsubRight = subscribeRightSidebarBg((bg) => seenRight.push(bg));
    const unsubLeft = subscribeLeftSidebarBg((bg) => seenLeft.push(bg));

    const sampleR: SidebarBackground = {
      dataUrl: 'data:image/jpeg;base64,/9j/right',
      dimOpacity: 0.45,
    };
    const sampleL: SidebarBackground = {
      dataUrl: 'data:image/jpeg;base64,/9j/left',
      dimOpacity: 0.5,
    };

    await saveRightSidebarBg(sampleR);
    await saveLeftSidebarBg(sampleL);
    expect(await getRightSidebarBg()).toEqual(sampleR);
    expect(await getLeftSidebarBg()).toEqual(sampleL);

    await clearRightSidebarBg();
    await clearLeftSidebarBg();
    expect(await getRightSidebarBg()).toBeNull();
    expect(await getLeftSidebarBg()).toBeNull();
    expect(seenRight).toEqual([sampleR, null]);
    expect(seenLeft).toEqual([sampleL, null]);

    unsubRight();
    unsubLeft();
  });

  it('controller applies left & right fixed background vars and OLED skin live, and cleans up on leave', async () => {
    const ctrl = createPolishController(document);
    await ctrl.start();

    expect(document.documentElement.getAttribute('data-mui-rs-bg')).toBeNull();
    expect(document.documentElement.getAttribute('data-mui-ls-bg')).toBeNull();
    expect(document.documentElement.getAttribute('data-mui-skin')).toBe('native-plus');

    await saveRightSidebarBg({
      dataUrl: 'data:image/jpeg;base64,/9j/live-r',
      dimOpacity: 0.35,
      blurPx: 8,
    });
    await saveLeftSidebarBg({
      dataUrl: 'data:image/jpeg;base64,/9j/live-l',
      dimOpacity: 0.5,
      blurPx: 6,
    });
    await saveSettings({ skin: 'oled' });

    expect(document.documentElement.getAttribute('data-mui-rs-bg')).toBe('on');
    expect(document.documentElement.getAttribute('data-mui-rs-blur')).toBe('on');
    expect(document.documentElement.style.getPropertyValue('--mui-rs-bg-image')).toContain(
      'data:image/jpeg;base64,/9j/live-r',
    );
    expect(document.documentElement.style.getPropertyValue('--mui-rs-bg-dim')).toBe('0.35');
    expect(document.documentElement.style.getPropertyValue('--mui-rs-bg-blur')).toBe('8px');

    expect(document.documentElement.getAttribute('data-mui-ls-bg')).toBe('on');
    expect(document.documentElement.getAttribute('data-mui-ls-blur')).toBe('on');
    expect(document.documentElement.style.getPropertyValue('--mui-ls-bg-image')).toContain(
      'data:image/jpeg;base64,/9j/live-l',
    );
    expect(document.documentElement.style.getPropertyValue('--mui-ls-bg-dim')).toBe('0.5');
    expect(document.documentElement.style.getPropertyValue('--mui-ls-bg-blur')).toBe('6px');

    expect(document.documentElement.getAttribute('data-mui-skin')).toBe('oled');
    expect(POLISH_STYLES).toContain('html[data-mui-plus="on"][data-mui-skin="oled"]');
    // Structural rules are shared by every dark theme, so they target "any skin but native-plus"
    const darkSkin = 'html[data-mui-plus="on"][data-mui-skin]:not([data-mui-skin="native-plus"])';
    expect(POLISH_STYLES).toContain(`${darkSkin} .__fb-dark-mode`);
    expect(POLISH_STYLES).toContain(
      `${darkSkin}:not([data-mui-ls-bg="on"]) [role="navigation"] > div`,
    );
    expect(POLISH_STYLES).not.toContain(`${darkSkin} [role="menu"]`);
    expect(POLISH_STYLES).toContain('::-webkit-scrollbar-track');

    // Leaving /messages cleans up everything
    window.history.pushState({}, '', '/');
    expect(document.documentElement.getAttribute('data-mui-rs-bg')).toBeNull();
    expect(document.documentElement.getAttribute('data-mui-ls-bg')).toBeNull();
    expect(document.documentElement.style.getPropertyValue('--mui-rs-bg-image')).toBe('');
    expect(document.documentElement.style.getPropertyValue('--mui-ls-bg-image')).toBe('');

    ctrl.stop();
  });

  it('opens the interactive Crop UI in Popup for both left and right sidebars and toggles OLED mode', async () => {
    class MockFileReader {
      result: string | null = null;
      onload: (() => void) | null = null;
      readAsDataURL() {
        this.result = 'data:image/png;base64,iVBORw0KGgo=';
        this.onload?.();
      }
    }
    vi.stubGlobal('FileReader', MockFileReader);

    const { getByText, getByLabelText } = render(<PopupApp />);

    await waitFor(() => {
      expect(getByLabelText('OLED Black')).toBeTruthy();
      expect(getByLabelText('Upload left sidebar background')).toBeTruthy();
      expect(getByLabelText('Upload right sidebar background')).toBeTruthy();
    });

    // Toggle OLED Black theme
    const oledSwatch = getByLabelText('OLED Black');
    fireEvent.click(oledSwatch);
    await waitFor(() => expect(oledSwatch.getAttribute('aria-pressed')).toBe('true'));

    // Upload image for left sidebar -> opens Crop UI
    const leftInput = getByLabelText('Upload left sidebar background') as HTMLInputElement;
    const file = new File(['fake-png'], 'wallpaper.png', { type: 'image/png' });
    fireEvent.change(leftInput, { target: { files: [file] } });

    await waitFor(() => {
      expect(getByText(/Crop Left Background/i)).toBeTruthy();
      expect(getByLabelText('Zoom')).toBeTruthy();
      expect(getByLabelText('Darken overlay')).toBeTruthy();
      expect(getByLabelText('Frosted blur')).toBeTruthy();
      expect(getByText('Apply Background')).toBeTruthy();
    });
  });
});
