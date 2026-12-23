// SPDX-FileCopyrightText: 2026 Judas Desloria
// SPDX-License-Identifier: MIT

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  createStickerPickerController,
  findStickerButtonFromTarget,
  STICKER_HIDDEN_ATTR,
  STICKER_PANEL_ATTR,
  STICKER_STYLE_ID,
  STICKER_TAB_ATTR,
  type StickerPickerController,
  type StickerPickerOptions,
} from '../../src/polish/stickerPickerController';
import { STICKER_BRIDGE_TAG } from '../../src/content/stickerBridge';
import type { StickerEditorDeps } from '../../src/polish/stickerEditor';
import { stickerLibraryIconSvg } from '../../src/polish/stickerIcon';
import { createPixelImage, type PixelImage } from '../../src/shared/stickerImage';
import { createMemoryStickerStore, type StickerStore } from '../../src/shared/stickerStore';

class FakeDataTransfer {
  files: File[] = [];
  items = { add: (file: File) => void this.files.push(file) };
}

const PAGE = `
  <div role="main">
    <div role="grid"><div role="row">Hello</div></div>
    <div class="composer-bar">
      <div role="textbox" contenteditable="true" id="composer"></div>
      <div role="button" id="sticker-btn" aria-label="Chọn nhãn dán"><svg></svg></div>
      <div role="button" id="gif-btn" aria-label="Chọn file GIF">GIF</div>
    </div>
  </div>
`;

const POPUP = `
  <div id="popup" role="dialog">
    <div class="picker-head">
      <button type="button" aria-label="Tìm kiếm nhãn dán">s</button>
      <div role="tablist" id="packs">
        <div role="tab" id="pack-a" aria-selected="true"><img alt="a" /></div>
        <div role="tab" id="pack-b" aria-selected="false"><img alt="b" /></div>
      </div>
      <button type="button" aria-label="Thêm">+</button>
    </div>
    <div id="native-grid">
      <img alt="1" /><img alt="2" /><img alt="3" /><img alt="4" />
    </div>
  </div>
`;

/** The real picker keeps its pack tabs and the "+" button in one flex row. */
const ROW_POPUP = `
  <div id="popup" role="dialog">
    <div class="picker-head" style="display:flex">
      <div id="wrap">
        <div role="tablist" id="packs">
          <div role="tab" id="pack-a" aria-selected="true"><img alt="a" /></div>
          <div role="tab" id="pack-b" aria-selected="false"><img alt="b" /></div>
        </div>
      </div>
      <button type="button" aria-label="Thêm">+</button>
    </div>
    <div id="native-grid">
      <img alt="1" /><img alt="2" /><img alt="3" /><img alt="4" />
    </div>
  </div>
`;

const png = (name = 'a.png'): File =>
  new File([new Uint8Array([1, 2, 3])], name, { type: 'image/png' });

async function flush(): Promise<void> {
  await vi.advanceTimersByTimeAsync(80);
}

describe('polish/stickerPickerController', () => {
  let ctrl: StickerPickerController | null = null;
  let enabled = true;
  let store: StickerStore;
  /** A 40x40 white picture with a red square: enough for the editor, no canvas needed. */
  const decode = vi.fn(async (): Promise<PixelImage> => {
    const img = createPixelImage(40, 40);
    for (let p = 0; p < 1600; p++) img.data.set([255, 255, 255, 255], p * 4);
    for (let y = 10; y < 30; y++)
      for (let x = 10; x < 30; x++) img.data.set([220, 30, 30, 255], (y * 40 + x) * 4);
    return img;
  });
  const editorDeps: StickerEditorDeps = {
    decode,
    encode: async (image) => ({
      blob: new Blob(['x'], { type: 'image/png' }),
      width: image.width,
      height: image.height,
    }),
    paint: () => undefined,
  };

  /** Picks pictures through the add tile's file input, as the file dialog would. */
  const pick = async (...files: File[]): Promise<void> => {
    const input = q<HTMLInputElement>('[data-mui-sticker-input]');
    Object.defineProperty(input, 'files', { value: files, configurable: true });
    input.dispatchEvent(new Event('change'));
    await flush();
  };
  const pressAdd = async (): Promise<void> => {
    q('.mui-se [data-act="done"]').click();
    await flush();
  };

  const q = <T extends HTMLElement = HTMLElement>(sel: string): T => {
    const el = document.querySelector<T>(sel);
    if (!el) throw new Error(`missing ${sel}`);
    return el;
  };

  const openPopup = async (): Promise<void> => {
    q('#sticker-btn').click();
    document.body.insertAdjacentHTML('beforeend', POPUP);
    await flush();
  };

  const boot = (extra: Partial<StickerPickerOptions> = {}): void => {
    ctrl = createStickerPickerController(document, {
      isEnabled: () => enabled,
      store,
      editor: editorDeps,
      encodeChatPicture: async () => new Blob(['w'], { type: 'image/webp' }),
      ...extra,
    });
    ctrl.start();
  };

  beforeEach(() => {
    vi.useFakeTimers();
    enabled = true;
    store = createMemoryStickerStore();
    document.documentElement.lang = 'vi';
    document.body.innerHTML = PAGE;
    (window as unknown as { DataTransfer: unknown }).DataTransfer = FakeDataTransfer;
    URL.createObjectURL = vi.fn(() => 'blob:sticker');
    URL.revokeObjectURL = vi.fn();
  });

  afterEach(() => {
    ctrl?.destroy();
    ctrl = null;
    delete (window as unknown as { DataTransfer?: unknown }).DataTransfer;
    vi.useRealTimers();
    document.body.innerHTML = '';
  });

  it('finds the composer sticker button but not the GIF button', () => {
    expect(findStickerButtonFromTarget(document, q('#sticker-btn').querySelector('svg'))).toBe(
      q('#sticker-btn'),
    );
    expect(findStickerButtonFromTarget(document, q('#gif-btn'))).toBeNull();
  });

  it('adds a tab as the first pack of the open sticker picker', async () => {
    boot();
    await openPopup();
    const tab = q(`[${STICKER_TAB_ATTR}]`);
    expect(tab.parentElement).toBe(q('#packs'));
    expect(q('#packs').firstElementChild).toBe(tab);
    expect(tab.getAttribute('role')).toBe('tab');
    expect(tab.getAttribute('aria-selected')).toBe('false');
    expect(tab.querySelector('svg')).not.toBeNull();
    expect(document.getElementById(STICKER_STYLE_ID)).not.toBeNull();
  });

  it('adds nothing unless the sticker button was clicked first', async () => {
    boot();
    document.body.insertAdjacentHTML('beforeend', POPUP);
    await flush();
    expect(document.querySelector(`[${STICKER_TAB_ATTR}]`)).toBeNull();
  });

  it('ignores tab rows in the navigation column', async () => {
    boot();
    q('#sticker-btn').click();
    document.body.insertAdjacentHTML(
      'beforeend',
      `<div role="navigation"><div><div role="tablist"><div role="tab">Inbox</div></div></div>
        <div><img /><img /><img /></div></div>`,
    );
    await flush();
    expect(document.querySelector(`[${STICKER_TAB_ATTR}]`)).toBeNull();
  });

  it('does nothing while the setting is off', async () => {
    enabled = false;
    boot();
    await openPopup();
    expect(document.querySelector(`[${STICKER_TAB_ATTR}]`)).toBeNull();
  });

  it('opening the tab hides the native grid and shows an add tile first', async () => {
    boot();
    await openPopup();
    q(`[${STICKER_TAB_ATTR}]`).click();
    await flush();

    expect(q('#native-grid').hasAttribute(STICKER_HIDDEN_ATTR)).toBe(true);
    const panel = q(`[${STICKER_PANEL_ATTR}]`);
    expect(panel.previousElementSibling).toBe(q('.picker-head'));
    const grid = panel.querySelector('.mui-st-grid')!;
    expect(grid.firstElementChild?.classList.contains('mui-st-add')).toBe(true);
    expect(grid.children).toHaveLength(1);
    expect(panel.textContent).toContain('Chưa có sticker nào');
    expect(q(`[${STICKER_TAB_ATTR}]`).getAttribute('aria-selected')).toBe('true');
    expect(q('#pack-a').hasAttribute('data-mui-sticker-dim')).toBe(true);
  });

  it('asks for a reload, quietly, once the extension has been updated under the page', async () => {
    // A script left in the tab: its runtime has no id any more and its storage throws
    vi.stubGlobal('chrome', { runtime: {} });
    store.list = async () => {
      throw new Error('Extension context invalidated.');
    };
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    boot();
    await openPopup();
    q(`[${STICKER_TAB_ATTR}]`).click();
    await flush();

    const panel = q(`[${STICKER_PANEL_ATTR}]`);
    expect(panel.textContent).toContain('Tải lại trang');
    // Nothing added now could be saved
    expect(panel.querySelector('.mui-st-add')).toBeNull();
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
    vi.unstubAllGlobals();
  });

  it('picking a native pack brings the native grid back', async () => {
    boot();
    await openPopup();
    q(`[${STICKER_TAB_ATTR}]`).click();
    await flush();
    q('#pack-b').click();
    await flush();

    expect(q('#native-grid').hasAttribute(STICKER_HIDDEN_ATTR)).toBe(false);
    expect(document.querySelector(`[${STICKER_PANEL_ATTR}]`)).toBeNull();
    expect(q(`[${STICKER_TAB_ATTR}]`).getAttribute('aria-selected')).toBe('false');
    expect(q('#pack-a').hasAttribute('data-mui-sticker-dim')).toBe(false);
  });

  it('clicking the custom tab again also gives the native grid back', async () => {
    boot();
    await openPopup();
    const tab = q(`[${STICKER_TAB_ATTR}]`);
    tab.click();
    await flush();
    tab.click();
    await flush();
    expect(q('#native-grid').hasAttribute(STICKER_HIDDEN_ATTR)).toBe(false);
  });

  describe('adding a sticker', () => {
    const openTab = async (): Promise<void> => {
      boot();
      await openPopup();
      q(`[${STICKER_TAB_ATTR}]`).click();
      await flush();
    };

    it('opens the editor instead of saving the picture straight away', async () => {
      await openTab();
      await pick(png('one.png'));

      expect(decode).toHaveBeenCalledTimes(1);
      expect(q('.mui-se')).not.toBeNull();
      // a dialog over the page, not something squeezed into the small pop-up
      expect(q('.mui-se').closest('.mui-se-overlay')?.parentElement).toBe(document.body);
      expect(document.querySelector(`[${STICKER_PANEL_ATTR}] .mui-se`)).toBeNull();
      expect(await store.list()).toHaveLength(0);
      expect(q('#native-grid').hasAttribute(STICKER_HIDDEN_ATTR)).toBe(true);
    });

    it('closes the dialog with Escape and leaves the library as it was', async () => {
      await openTab();
      await pick(png('one.png'));
      q('.mui-se').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      await flush();
      expect(document.querySelector('.mui-se-overlay')).toBeNull();
      expect(document.querySelector('.mui-st-grid')).not.toBeNull();
      expect(await store.list()).toHaveLength(0);
    });

    it('closes the dialog when the pop-up goes away', async () => {
      await openTab();
      await pick(png('one.png'));
      document.getElementById('popup')?.remove();
      await flush();
      expect(document.querySelector('.mui-se-overlay')).toBeNull();
    });

    it('saves the sticker when Add is pressed and shows it right after the add tile', async () => {
      await openTab();
      await pick(png('one.png'));
      await pressAdd();

      expect(await store.list()).toHaveLength(1);
      expect(document.querySelector('.mui-se')).toBeNull();
      const grid = q('.mui-st-grid');
      expect(grid.children).toHaveLength(2);
      expect(grid.children[1].querySelector('img')?.getAttribute('src')).toBe('blob:sticker');
      expect(document.querySelector('.mui-st-empty')).toBeNull();
    });

    it('saves nothing when the editor is cancelled', async () => {
      await openTab();
      await pick(png());
      q('.mui-se [data-act="cancel"]').click();
      await flush();

      expect(await store.list()).toHaveLength(0);
      expect(document.querySelector('.mui-se')).toBeNull();
      expect(q('.mui-st-grid').children).toHaveLength(1);
    });

    it('goes through several pictures one editor at a time', async () => {
      await openTab();
      await pick(png('a.png'), png('b.png'));
      expect(q('.mui-se-title').textContent).toBe('Edit sticker (1 of 2)');
      await pressAdd();
      expect(q('.mui-se-title').textContent).toBe('Edit sticker (2 of 2)');
      expect(await store.list()).toHaveLength(1);
      await pressAdd();

      expect(await store.list()).toHaveLength(2);
      expect(q('.mui-st-grid').children).toHaveLength(3);
    });

    it('Cancel drops the pictures that are still waiting', async () => {
      await openTab();
      await pick(png('a.png'), png('b.png'), png('c.png'));
      await pressAdd();
      q('.mui-se [data-act="cancel"]').click();
      await flush();

      expect(await store.list()).toHaveLength(1);
      expect(document.querySelector('.mui-se')).toBeNull();
    });

    it('adds pictures dropped on the panel to the queue of an open editor', async () => {
      await openTab();
      await pick(png('a.png'));
      const panel = q(`[${STICKER_PANEL_ATTR}]`);
      const drop = new Event('drop', { bubbles: true, cancelable: true });
      Object.defineProperty(drop, 'dataTransfer', { value: { files: [png('b.png')] } });
      panel.dispatchEvent(drop);
      await flush();
      expect(q('.mui-se-title').textContent).toBe('Edit sticker (1 of 2)');
    });

    it('skips files that are not pictures', async () => {
      await openTab();
      await pick(new File(['hi'], 'a.txt', { type: 'text/plain' }));
      expect(decode).not.toHaveBeenCalled();
      expect(document.querySelector('.mui-se')).toBeNull();
    });

    it('tells the user when a picture cannot be opened, and carries on with the next', async () => {
      decode.mockRejectedValueOnce(new Error('bad'));
      vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      await openTab();
      await pick(png('bad.png'), png('good.png'));
      expect(q('.mui-se-title').textContent).toBe('Edit sticker (2 of 2)');
      await pressAdd();

      expect(await store.list()).toHaveLength(1);
      expect(q('.mui-st-status').textContent).toContain('Không mở được ảnh này');
    });

    it('closes the editor, and forgets the queue, when another pack is picked', async () => {
      await openTab();
      await pick(png('a.png'), png('b.png'));
      q('#pack-b').click();
      await flush();

      expect(document.querySelector('.mui-se')).toBeNull();
      expect(q('#native-grid').hasAttribute(STICKER_HIDDEN_ATTR)).toBe(false);
      expect(await store.list()).toHaveLength(0);
    });

    it('keeps the editor in English on a Vietnamese page', async () => {
      await openTab();
      await pick(png());
      expect(q('.mui-se').textContent).toContain('Outlined');
      expect(q('.mui-se').textContent).not.toMatch(/[ăâđêôơư]/i);
    });
  });

  describe('with a sticker in the library', () => {
    const openLibrary = async (extra: Partial<StickerPickerOptions> = {}): Promise<void> => {
      await store.add({ blob: new Blob(['x'], { type: 'image/png' }), width: 64, height: 64 });
      boot(extra);
      await openPopup();
      q(`[${STICKER_TAB_ATTR}]`).click();
      await flush();
    };

    const pasteOnce = async (): Promise<File[]> => {
      const pasted: File[] = [];
      q('#composer').addEventListener('paste', (event) => {
        const data = (event as unknown as { clipboardData: FakeDataTransfer }).clipboardData;
        pasted.push(...data.files);
      });
      q('.mui-st-item').click();
      await vi.advanceTimersByTimeAsync(10);
      return pasted;
    };

    it('sends the original picture when it cannot be turned into a WebP', async () => {
      await openLibrary({ encodeChatPicture: async () => null });
      const pasted = await pasteOnce();
      expect(pasted).toHaveLength(1);
      expect(pasted[0].type).toBe('image/png');
      expect(pasted[0].name).toMatch(/\.png$/);
    });

    it('sends the original picture when making the WebP fails', async () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      await openLibrary({
        encodeChatPicture: async () => {
          throw new Error('no canvas');
        },
      });
      const pasted = await pasteOnce();
      expect(pasted).toHaveLength(1);
      expect(pasted[0].name).toMatch(/\.png$/);
      expect(warn).toHaveBeenCalled();
    });

    it('says stickers go out as pictures in a chat that is not encrypted', async () => {
      await openLibrary();
      expect(q('.mui-st-hint').textContent).toContain('không mã hóa đầu cuối');
    });

    it('does not say that in an encrypted chat', async () => {
      window.history.pushState({}, '', '/messages/e2ee/t/1/');
      try {
        await openLibrary();
        expect(document.querySelector('.mui-st-hint')).toBeNull();
      } finally {
        window.history.pushState({}, '', '/');
      }
    });

    it('pastes the sticker into the composer and presses send', async () => {
      await openLibrary();
      const composer = q('#composer');
      const pasted: File[] = [];
      composer.addEventListener('paste', (event) => {
        const data = (event as unknown as { clipboardData: FakeDataTransfer }).clipboardData;
        pasted.push(...data.files);
        // Messenger shows its send button once an attachment is staged.
        q('.composer-bar').insertAdjacentHTML(
          'beforeend',
          '<div role="button" id="send-btn" aria-label="Nhấn Enter để gửi">➤</div>',
        );
      });
      const sendClick = vi.fn();

      q('.mui-st-item').click();
      await vi.advanceTimersByTimeAsync(10);
      expect(pasted).toHaveLength(1);
      // a small WebP, so Messenger keeps the transparent background
      expect(pasted[0].type).toBe('image/webp');
      expect(pasted[0].name).toMatch(/\.webp$/);

      q('.composer-bar').addEventListener('click', sendClick);
      await vi.advanceTimersByTimeAsync(400);
      expect(sendClick).toHaveBeenCalledTimes(1);
      expect(q('.mui-st-status').textContent).toBe('');
    });

    it('leaves the sticker staged when the user had typed a message', async () => {
      await openLibrary();
      const composer = q('#composer');
      composer.textContent = 'đang gõ dở';
      const sendClick = vi.fn();
      composer.addEventListener('paste', () => {
        q('.composer-bar').insertAdjacentHTML(
          'beforeend',
          '<div role="button" id="send-btn" aria-label="Nhấn Enter để gửi">➤</div>',
        );
      });
      q('.composer-bar').addEventListener('click', sendClick);

      q('.mui-st-item').click();
      await vi.advanceTimersByTimeAsync(600);
      expect(sendClick).not.toHaveBeenCalled();
      expect(q('.mui-st-status').textContent).toContain('nhấn Enter để gửi');
    });

    it('says so when the send button never appears', async () => {
      await openLibrary();
      q('.mui-st-item').click();
      await vi.advanceTimersByTimeAsync(6000);
      expect(q('.mui-st-status').textContent).toContain('nhấn Enter để gửi');
    });

    it('needs two taps on the cross to delete a sticker', async () => {
      await openLibrary();
      q('.mui-st-del').click();
      await flush();
      expect(await store.list()).toHaveLength(1);
      expect(q('.mui-st-del').getAttribute('data-armed')).toBe('true');

      q('.mui-st-del').click();
      await flush();
      expect(await store.list()).toHaveLength(0);
      expect(document.querySelector('.mui-st-item')).toBeNull();
    });

    it('does not delete when the second tap comes too late', async () => {
      await openLibrary();
      q('.mui-st-del').click();
      await vi.advanceTimersByTimeAsync(2500);
      expect(q('.mui-st-del').hasAttribute('data-armed')).toBe(false);
      q('.mui-st-del').click();
      await flush();
      expect(await store.list()).toHaveLength(1);
    });
  });

  describe('real stickers in encrypted chats', () => {
    let armMessages: Array<{ id: string; blob: Blob }>;
    let disarmed: string[];
    let nativeClicks: number;
    let bridge: { ok: boolean; swapOnClick: boolean };

    const post = (data: Record<string, unknown>): void => {
      setTimeout(() => {
        const event = new MessageEvent('message', {
          data: { [STICKER_BRIDGE_TAG]: true, ...data },
        });
        Object.defineProperty(event, 'source', { value: window });
        window.dispatchEvent(event);
      }, 0);
    };

    const openEncrypted = async (
      start: (c: StickerPickerController) => void = (c) => c.start(),
      withTile = true,
    ): Promise<void> => {
      await store.add({ blob: new Blob(['x'], { type: 'image/png' }), width: 64, height: 64 });
      ctrl = createStickerPickerController(document, {
        isEnabled: () => enabled,
        store,
        editor: editorDeps,
        ...(realEnabled === null ? {} : { isRealStickerEnabled: () => realEnabled! }),
      });
      start(ctrl);
      await openPopup();
      if (withTile) {
        q('#native-grid').insertAdjacentHTML(
          'beforeend',
          '<div role="button" tabindex="0" id="native-tile" aria-label="Wave sticker"><img alt="" /></div>',
        );
        q('#native-tile').addEventListener('click', () => {
          nativeClicks += 1;
          if (bridge.swapOnClick)
            post({ type: 'swapped', id: armMessages[armMessages.length - 1].id });
        });
      }
      q(`[${STICKER_TAB_ATTR}]`).click();
      await flush();
    };

    let realEnabled: boolean | null;

    beforeEach(() => {
      armMessages = [];
      disarmed = [];
      nativeClicks = 0;
      realEnabled = null;
      bridge = { ok: true, swapOnClick: true };
      window.history.pushState({}, '', '/messages/e2ee/t/1/');
      vi.spyOn(window, 'postMessage').mockImplementation(((data: Record<string, unknown>) => {
        if (data?.[STICKER_BRIDGE_TAG] !== true) return;
        if (data.type === 'arm') {
          armMessages.push({ id: String(data.id), blob: data.blob as Blob });
          post({ type: 'armed', id: data.id, ok: bridge.ok });
        } else if (data.type === 'disarm') {
          disarmed.push(String(data.id));
        }
      }) as typeof window.postMessage);
    });

    afterEach(() => {
      window.history.pushState({}, '', '/');
    });

    it('answers the download of a native sticker with our picture instead of pasting a photo', async () => {
      await openEncrypted();
      let pastes = 0;
      q('#composer').addEventListener('paste', () => (pastes += 1));

      q('.mui-st-item').click();
      await vi.advanceTimersByTimeAsync(50);

      expect(armMessages).toHaveLength(1);
      expect(armMessages[0].blob.type).toBe('image/png');
      expect(nativeClicks).toBe(1);
      expect(pastes).toBe(0);
      expect(q('.mui-st-status').textContent).toBe('');
      expect(disarmed).toHaveLength(0);
    });

    it('falls back to a pasted picture when the page cannot do the swap', async () => {
      bridge.ok = false;
      await openEncrypted();
      let pastes = 0;
      q('#composer').addEventListener('paste', () => (pastes += 1));

      q('.mui-st-item').click();
      await vi.advanceTimersByTimeAsync(50);

      expect(nativeClicks).toBe(0);
      expect(pastes).toBe(1);
    });

    it('sends a picture in chats that are not encrypted', async () => {
      window.history.pushState({}, '', '/messages/t/1/');
      await openEncrypted();
      let pastes = 0;
      q('#composer').addEventListener('paste', () => (pastes += 1));

      q('.mui-st-item').click();
      await vi.advanceTimersByTimeAsync(50);

      expect(armMessages).toHaveLength(0);
      expect(nativeClicks).toBe(0);
      expect(pastes).toBe(1);
    });

    it('sends a picture when the real-sticker setting is off', async () => {
      realEnabled = false;
      await openEncrypted();
      let pastes = 0;
      q('#composer').addEventListener('paste', () => (pastes += 1));

      q('.mui-st-item').click();
      await vi.advanceTimersByTimeAsync(50);

      expect(armMessages).toHaveLength(0);
      expect(pastes).toBe(1);
    });

    it('sends a picture when there is no native sticker to tap', async () => {
      await openEncrypted((c) => c.start(), false);
      let pastes = 0;
      q('#composer').addEventListener('paste', () => (pastes += 1));

      q('.mui-st-item').click();
      await vi.advanceTimersByTimeAsync(50);

      expect(armMessages).toHaveLength(0);
      expect(pastes).toBe(1);
    });

    it('does not paste a second copy when the swap never happens', async () => {
      bridge.swapOnClick = false;
      await openEncrypted();
      let pastes = 0;
      q('#composer').addEventListener('paste', () => (pastes += 1));

      q('.mui-st-item').click();
      await vi.advanceTimersByTimeAsync(4600);

      expect(nativeClicks).toBe(1);
      expect(pastes).toBe(0);
      expect(disarmed).toHaveLength(1);
      expect(q('.mui-st-status').textContent).toContain('Không gửi được sticker');
    });

    it('can send again after a swap', async () => {
      await openEncrypted();
      q('.mui-st-item').click();
      await vi.advanceTimersByTimeAsync(50);
      q('.mui-st-item').click();
      await vi.advanceTimersByTimeAsync(50);
      expect(nativeClicks).toBe(2);
      expect(armMessages).toHaveLength(2);
    });
  });

  it('says it cannot send when no chat is open', async () => {
    await store.add({ blob: new Blob(['x'], { type: 'image/png' }), width: 1, height: 1 });
    document.querySelector('#composer')?.remove();
    boot();
    await openPopup();
    q(`[${STICKER_TAB_ATTR}]`).click();
    await flush();
    q('.mui-st-item').click();
    await flush();
    expect(q('.mui-st-status').textContent).toContain('mở một cuộc trò chuyện');
  });

  it('puts the tab back when the picker redraws its row', async () => {
    boot();
    await openPopup();
    q(`[${STICKER_TAB_ATTR}]`).remove();
    await flush();
    expect(document.querySelectorAll(`[${STICKER_TAB_ATTR}]`)).toHaveLength(1);
  });

  it('cleans up when the picker closes', async () => {
    boot();
    await openPopup();
    q(`[${STICKER_TAB_ATTR}]`).click();
    await flush();
    q('#popup').remove();
    await flush();
    expect(document.querySelector(`[${STICKER_TAB_ATTR}]`)).toBeNull();
    expect(document.querySelector(`[${STICKER_PANEL_ATTR}]`)).toBeNull();
  });

  it('adds the tab again the next time the picker opens', async () => {
    boot();
    await openPopup();
    q('#popup').remove();
    await flush();
    await openPopup();
    expect(document.querySelectorAll(`[${STICKER_TAB_ATTR}]`)).toHaveLength(1);
  });

  it('removes its tab and styles when switched off, and when destroyed', async () => {
    boot();
    await openPopup();
    q(`[${STICKER_TAB_ATTR}]`).click();
    await flush();

    enabled = false;
    ctrl?.sync();
    expect(document.querySelector(`[${STICKER_TAB_ATTR}]`)).toBeNull();
    expect(q('#native-grid').hasAttribute(STICKER_HIDDEN_ATTR)).toBe(false);

    ctrl?.destroy();
    ctrl = null;
    expect(document.getElementById(STICKER_STYLE_ID)).toBeNull();
  });

  describe('placing the tab first in the row', () => {
    const openRowPopup = async (): Promise<void> => {
      q('#sticker-btn').click();
      document.body.insertAdjacentHTML('beforeend', ROW_POPUP);
      await flush();
    };

    it('goes before the pack tabs, as the first thing in the row', async () => {
      boot();
      await openRowPopup();
      const tab = q(`[${STICKER_TAB_ATTR}]`);
      expect(tab.parentElement).toBe(q('.picker-head'));
      expect(tab.nextElementSibling).toBe(q('#wrap'));
      expect(q('.picker-head').firstElementChild).toBe(tab);
    });

    it('still opens its panel and gives the native grid back', async () => {
      boot();
      await openRowPopup();
      q(`[${STICKER_TAB_ATTR}]`).click();
      await flush();
      expect(q('#native-grid').hasAttribute(STICKER_HIDDEN_ATTR)).toBe(true);
      q('#pack-b').click();
      await flush();
      expect(q('#native-grid').hasAttribute(STICKER_HIDDEN_ATTR)).toBe(false);
    });

    it('is put back after a redraw of the row', async () => {
      boot();
      await openRowPopup();
      q(`[${STICKER_TAB_ATTR}]`).remove();
      await flush();
      expect(q('.picker-head').firstElementChild).toBe(q(`[${STICKER_TAB_ATTR}]`));
    });

    it('moves back into the tab list when the row would overflow the picker', async () => {
      const rect = (left: number, width: number): DOMRect =>
        ({
          left,
          x: left,
          right: left + width,
          width,
          height: width > 0 ? 39 : 0,
          top: 0,
          y: 0,
          bottom: width > 0 ? 39 : 0,
        }) as DOMRect;
      vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (
        this: Element,
      ) {
        if (this.id === 'popup' || this.classList.contains('picker-head')) return rect(0, 278);
        if (this.hasAttribute(STICKER_TAB_ATTR)) return rect(250, 39); // ends at 289, past 278
        return rect(0, 0);
      });
      boot();
      await openRowPopup();
      expect(q(`[${STICKER_TAB_ATTR}]`).parentElement).toBe(q('.picker-head'));
      await vi.advanceTimersByTimeAsync(200);
      expect(q(`[${STICKER_TAB_ATTR}]`).parentElement).toBe(q('#packs'));
    });

    it('narrows a fixed-width tab list by its own width before giving up on the first slot', async () => {
      const rect = (left: number, width: number): DOMRect =>
        ({
          left,
          x: left,
          right: left + width,
          width,
          height: width > 0 ? 39 : 0,
          top: 0,
          y: 0,
          bottom: width > 0 ? 39 : 0,
        }) as DOMRect;
      vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (
        this: Element,
      ) {
        const wrap = document.getElementById('wrap');
        const narrowed = Boolean(wrap?.style.getPropertyValue('width'));
        if (this.id === 'popup' || this.classList.contains('picker-head')) return rect(0, 278);
        if (this.hasAttribute(STICKER_TAB_ATTR)) return narrowed ? rect(0, 39) : rect(250, 39);
        if (this.id === 'wrap') return narrowed ? rect(39, 200) : rect(39, 239);
        if (this.getAttribute('role') === 'tab') return rect(0, 39);
        return rect(0, 0);
      });
      boot();
      await openRowPopup();
      await vi.advanceTimersByTimeAsync(1000);
      expect(q(`[${STICKER_TAB_ATTR}]`).parentElement).toBe(q('.picker-head'));
      expect(q('#wrap').style.getPropertyValue('width')).toBe('200px');

      ctrl?.destroy();
      ctrl = null;
      expect(q('#wrap').style.getPropertyValue('width')).toBe('');
    });

    it('stays in the row when everything fits', async () => {
      const rect = (left: number, width: number): DOMRect =>
        ({
          left,
          x: left,
          right: left + width,
          width,
          height: width > 0 ? 39 : 0,
          top: 0,
          y: 0,
          bottom: width > 0 ? 39 : 0,
        }) as DOMRect;
      vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (
        this: Element,
      ) {
        if (this.id === 'popup' || this.classList.contains('picker-head')) return rect(0, 278);
        if (this.hasAttribute(STICKER_TAB_ATTR)) return rect(0, 39);
        if (this.id === 'wrap') return rect(39, 200);
        return rect(0, 0);
      });
      boot();
      await openRowPopup();
      await vi.advanceTimersByTimeAsync(800);
      expect(q(`[${STICKER_TAB_ATTR}]`).parentElement).toBe(q('.picker-head'));
    });
  });

  it('copies the size of the neighbouring pack tabs and the height of the visible row', async () => {
    const box = (w: number, h: number): DOMRect =>
      ({ width: w, height: h, x: 0, y: 0, top: 0, left: 0, right: w, bottom: h }) as DOMRect;
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: Element,
    ) {
      if (this.id === 'packs') return box(239, 39);
      if (this.getAttribute('role') === 'tab' && !this.hasAttribute(STICKER_TAB_ATTR)) {
        return box(39, 60);
      }
      if (this.tagName === 'IMG' && this.closest('[role="tab"]')) return box(22, 22);
      return box(0, 0);
    });
    boot();
    await openPopup();
    const tab = q(`[${STICKER_TAB_ATTR}]`);
    expect(tab.style.getPropertyValue('--mui-st-w')).toBe('39px');
    expect(tab.style.getPropertyValue('--mui-st-h')).toBe('60px');
    // the row shows 39px of a 60px tab, so the icon is centred and the underline sits in those 39px
    expect(tab.style.getPropertyValue('--mui-st-vh')).toBe('39px');
    expect(tab.querySelector('svg')?.getAttribute('width')).toBe('22');
  });

  it('falls back to a small icon when nothing can be measured', async () => {
    boot();
    await openPopup();
    expect(q(`[${STICKER_TAB_ATTR}] svg`).getAttribute('width')).toBe('20');
  });

  it('uses English labels on an English page', async () => {
    document.documentElement.lang = 'en';
    boot();
    await openPopup();
    expect(q(`[${STICKER_TAB_ATTR}]`).getAttribute('aria-label')).toBe('Your stickers');
  });

  it('draws the library icon in the current text colour', () => {
    const svg = stickerLibraryIconSvg(28);
    expect(svg).toContain('currentColor');
    expect(svg).toContain('<mask');
    expect(stickerLibraryIconSvg()).not.toBe(svg); // every copy gets its own mask id
  });
});
