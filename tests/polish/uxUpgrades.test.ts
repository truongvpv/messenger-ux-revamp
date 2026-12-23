// SPDX-FileCopyrightText: 2026 Judas Desloria
// SPDX-License-Identifier: MIT

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createInstantTypeController } from '../../src/polish/instantTypeController';
import {
  createLikeConfirmController,
  isQuickLikeButton,
  LIKE_CONFIRM_PILL_ID,
} from '../../src/polish/likeConfirmController';
import {
  createPrivacyShieldController,
  PRIVACY_TOAST_ID,
} from '../../src/polish/privacyShieldController';
import { POLISH_STYLES } from '../../src/polish/polishStyles';
import type { PrivacyMode } from '../../src/shared/settings';

describe('polish/instantTypeController', () => {
  beforeEach(() => {
    document.body.innerHTML = `
      <div id="mount_0_0_fb">
        <div role="navigation">
          <input type="search" id="left-search" />
        </div>
        <div role="main">
          <div class="chat-header">
            <h2>Phạm Hiếu</h2>
            <div role="button" aria-label="Thông tin về cuộc trò chuyện">i</div>
          </div>
          <div role="grid"><div role="row">Hi</div></div>
          <div class="composer-bar">
            <div role="textbox" contenteditable="true" id="composer" tabindex="0"></div>
          </div>
        </div>
      </div>
    `;
  });

  it('redirects printable keystrokes to the chat composer when nothing editable is focused', () => {
    const ctrl = createInstantTypeController(document, { isEnabled: () => true });
    ctrl.start();

    const composer = document.getElementById('composer')!;
    const focusSpy = vi.spyOn(composer, 'focus');

    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'h', bubbles: true }));
    expect(focusSpy).toHaveBeenCalledTimes(1);

    ctrl.destroy();
  });

  it('does NOT hijack modifiers, Spacebar, typing in search input, or open dialogs', () => {
    const ctrl = createInstantTypeController(document, { isEnabled: () => true });
    ctrl.start();

    const composer = document.getElementById('composer')!;
    const focusSpy = vi.spyOn(composer, 'focus');

    // Modifier shortcut -> ignored
    document.body.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'c', metaKey: true, bubbles: true }),
    );
    // Spacebar -> ignored
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }));
    expect(focusSpy).not.toHaveBeenCalled();

    // Typing inside search input -> ignored
    const search = document.getElementById('left-search') as HTMLInputElement;
    search.focus();
    search.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', bubbles: true }));
    expect(focusSpy).not.toHaveBeenCalled();
    search.blur();

    // Open Facebook dialog -> ignored
    const dlg = document.createElement('div');
    dlg.setAttribute('role', 'dialog');
    document.body.appendChild(dlg);
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'x', bubbles: true }));
    expect(focusSpy).not.toHaveBeenCalled();

    ctrl.destroy();
  });

  it('keeps chat composer focused ("Type everywhere") across roving-tabindex E2EE message rows, empty space clicks, focusin steals, and thread switches without hijacking buttons, search, links, or selections', () => {
    vi.useFakeTimers();
    try {
      document.body.innerHTML = `
        <div id="mount_0_0_fb">
          <div role="navigation">
            <input type="search" id="left-search" />
            <div id="nav-empty">Sidebar</div>
          </div>
          <div role="main" id="chat-main">
            <div data-mui-chat-header="true" id="chat-header">
              <h2>Huy Lê</h2>
              <div role="button" id="info-btn" aria-label="Thông tin về cuộc trò chuyện">i</div>
            </div>
            <div role="log" id="msg-log">
              <div role="article">
                <div id="msg-row-wrap" data-scope="messages_table" tabindex="0" aria-label="At 3:34 PM, Huy: hey hey">
                  <div id="msg-bubble">hey hey</div>
                  <a id="msg-link" href="https://example.com">Link</a>
                  <button id="msg-btn" type="button">React</button>
                  <img id="msg-img" src="https://example.com/pic.jpg" />
                  <div id="pointer-chip" style="cursor: pointer;">❤️ 2</div>
                </div>
              </div>
            </div>
            <div class="composer-bar">
              <div role="textbox" contenteditable="true" data-lexical-editor="true" id="composer" tabindex="0"></div>
            </div>
          </div>
          <div data-mui-right-sidebar="true" id="rs"><span>Thông tin về đoạn chat</span></div>
        </div>
      `;

      let typeEverywhereEnabled = true;
      const ctrl = createInstantTypeController(document, {
        isEnabled: () => typeEverywhereEnabled,
      });
      ctrl.start();

      const composer = document.getElementById('composer')!;
      const focusSpy = vi.spyOn(composer, 'focus');

      // Clicking a text bubble inside Facebook's roving tabindex="0" div[data-scope="messages_table"] focuses composer!
      const bubble = document.getElementById('msg-bubble')!;
      bubble.dispatchEvent(
        new MouseEvent('click', { button: 0, detail: 1, bubbles: true, cancelable: true }),
      );
      expect(focusSpy).toHaveBeenCalledTimes(1);
      expect(focusSpy).toHaveBeenLastCalledWith({ preventScroll: true });

      // Simulate Facebook's FocusScope stealing focus onto div[data-scope="messages_table"]
      const msgRowWrap = document.getElementById('msg-row-wrap')!;
      msgRowWrap.focus();
      expect(document.activeElement).toBe(msgRowWrap);
      vi.advanceTimersByTime(40);
      expect(focusSpy).toHaveBeenCalledTimes(2);
      expect(document.activeElement).toBe(composer);

      // Clicking buttons, links, images, pointer chips, header, left/right sidebars must NOT steal focus
      composer.blur();
      focusSpy.mockClear();
      for (const id of [
        'msg-btn',
        'info-btn',
        'msg-link',
        'msg-img',
        'pointer-chip',
        'chat-header',
        'nav-empty',
        'rs',
      ]) {
        const el = document.getElementById(id)!;
        el.addEventListener('click', (e) => e.preventDefault(), { once: true });
        el.dispatchEvent(
          new MouseEvent('click', { button: 0, detail: 1, bubbles: true, cancelable: true }),
        );
      }
      expect(focusSpy).not.toHaveBeenCalled();

      // Focusing Search input in left sidebar must NEVER be hijacked
      const search = document.getElementById('left-search') as HTMLInputElement;
      search.focus();
      vi.advanceTimersByTime(300);
      expect(document.activeElement).toBe(search);
      expect(focusSpy).not.toHaveBeenCalled();
      search.blur();

      // Double-click (selecting a word) -> ignored
      bubble.dispatchEvent(
        new MouseEvent('click', { button: 0, detail: 2, bubbles: true, cancelable: true }),
      );
      expect(focusSpy).not.toHaveBeenCalled();

      // Drag-selection (> 6px movement) -> ignored
      bubble.dispatchEvent(
        new MouseEvent('pointerdown', { button: 0, clientX: 100, clientY: 200, bubbles: true }),
      );
      window.dispatchEvent(
        new MouseEvent('pointerup', { button: 0, clientX: 160, clientY: 200, bubbles: true }),
      );
      bubble.dispatchEvent(
        new MouseEvent('click', {
          button: 0,
          detail: 1,
          clientX: 160,
          clientY: 200,
          bubbles: true,
          cancelable: true,
        }),
      );
      expect(focusSpy).not.toHaveBeenCalled();

      // Switching conversation threads auto-focuses the composer cleanly
      vi.advanceTimersByTime(300);
      ctrl.onRouteChange();
      vi.advanceTimersByTime(100);
      expect(focusSpy).toHaveBeenCalledTimes(1);
      composer.blur();
      focusSpy.mockClear();

      // Turning off Type everywhere disables it cleanly
      typeEverywhereEnabled = false;
      bubble.dispatchEvent(
        new MouseEvent('click', { button: 0, detail: 1, bubbles: true, cancelable: true }),
      );
      ctrl.onRouteChange();
      vi.advanceTimersByTime(300);
      expect(focusSpy).not.toHaveBeenCalled();

      ctrl.destroy();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('polish/likeConfirmController', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    document.body.innerHTML = `
      <div id="mount_0_0_fb">
        <div role="main">
          <div role="grid"><div role="row">Msg</div></div>
          <div class="composer-bar">
            <div role="textbox" contenteditable="true" id="composer"></div>
            <div role="button" id="like-btn" aria-label="Gửi lượt thích">👍</div>
            <div role="button" id="custom-emoji-btn" aria-label="Gửi ❤️">❤️</div>
            <div role="button" id="send-text-btn" aria-label="Nhấn Enter để gửi">➤</div>
            <div role="button" id="emoji-picker-btn" aria-label="Chọn biểu tượng cảm xúc">☺</div>
          </div>
        </div>
      </div>
    `;
  });

  afterEach(() => {
    vi.useRealTimers();
    document.getElementById(LIKE_CONFIRM_PILL_ID)?.remove();
  });

  it('recognizes Vietnamese, English, and custom emoji quick-like buttons while excluding normal send & emoji picker', () => {
    expect(isQuickLikeButton(document.getElementById('like-btn'))).toBe(true);
    expect(isQuickLikeButton(document.getElementById('custom-emoji-btn'))).toBe(true);
    expect(isQuickLikeButton(document.getElementById('send-text-btn'))).toBe(false);
    expect(isQuickLikeButton(document.getElementById('emoji-picker-btn'))).toBe(false);
  });

  it('blocks first click with confirmation pill and sends on second click within 1.6s', () => {
    const likeBtn = document.getElementById('like-btn')!;
    const nativeSend = vi.fn();
    likeBtn.addEventListener('click', nativeSend);

    const ctrl = createLikeConfirmController(document, { isEnabled: () => true });
    ctrl.start();

    // 1st click -> blocked and armed
    likeBtn.click();
    expect(nativeSend).not.toHaveBeenCalled();
    expect(likeBtn.getAttribute('data-mui-like-armed')).toBe('true');
    const pill = document.getElementById(LIKE_CONFIRM_PILL_ID);
    expect(pill?.getAttribute('data-visible')).toBe('true');
    expect(pill?.textContent).toBe('Bấm lần nữa để gửi');

    // 2nd click within 1.6s -> allowed through!
    vi.advanceTimersByTime(400);
    likeBtn.click();
    expect(nativeSend).toHaveBeenCalledTimes(1);
    expect(likeBtn.getAttribute('data-mui-like-armed')).toBeNull();
    expect(pill?.getAttribute('data-visible')).toBe('false');

    // Auto-disarms after 1.6s if user doesn't click again
    likeBtn.click();
    expect(nativeSend).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1700);
    expect(likeBtn.getAttribute('data-mui-like-armed')).toBeNull();

    // Never blocks if user has text in the composer
    document.getElementById('composer')!.textContent = 'hello';
    likeBtn.click();
    expect(nativeSend).toHaveBeenCalledTimes(2);
    document.getElementById('composer')!.textContent = '';

    // Pressing and holding (>= 240ms) bypasses confirmation so Facebook's giant growing Like sends natively!
    likeBtn.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0 }));
    vi.advanceTimersByTime(320);
    likeBtn.click();
    expect(nativeSend).toHaveBeenCalledTimes(3);
    expect(likeBtn.getAttribute('data-mui-like-armed')).toBeNull();

    ctrl.destroy();
    expect(document.getElementById(LIKE_CONFIRM_PILL_ID)).toBeNull();
  });

  describe('from the keyboard', () => {
    /** Like a browser: Enter on a focused button fires keydown, then click unless it was prevented. */
    const pressEnter = (btn: HTMLElement, repeat = false): void => {
      const notPrevented = btn.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', repeat, bubbles: true, cancelable: true }),
      );
      if (notPrevented) btn.click();
    };

    const setup = () => {
      const likeBtn = document.getElementById('like-btn')!;
      const nativeSend = vi.fn();
      likeBtn.addEventListener('click', nativeSend);
      const ctrl = createLikeConfirmController(document, { isEnabled: () => true });
      ctrl.start();
      return { likeBtn, nativeSend, ctrl };
    };

    it('sends on the second Enter', () => {
      const { likeBtn, nativeSend, ctrl } = setup();
      pressEnter(likeBtn);
      expect(nativeSend).not.toHaveBeenCalled();
      pressEnter(likeBtn);
      expect(nativeSend).toHaveBeenCalledTimes(1);
      ctrl.destroy();
    });

    it('does not count the auto-repeat of a held Enter as the confirmation', () => {
      const { likeBtn, nativeSend, ctrl } = setup();
      pressEnter(likeBtn);
      for (let i = 0; i < 5; i++) pressEnter(likeBtn, true);
      expect(nativeSend).not.toHaveBeenCalled();
      ctrl.destroy();
    });

    it('still cancels the confirmation when another key is pressed', () => {
      const { likeBtn, ctrl } = setup();
      pressEnter(likeBtn);
      document
        .getElementById('composer')!
        .dispatchEvent(new KeyboardEvent('keydown', { key: 'a', bubbles: true }));
      expect(likeBtn.getAttribute('data-mui-like-armed')).toBeNull();
      ctrl.destroy();
    });
  });
});

describe('polish/privacyShieldController', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    document.body.innerHTML = `
      <div id="mount_0_0_fb">
        <div role="main">
          <div class="chat-header-div">
            <h2>66B NGUYỄN SĨ SÁCH</h2>
            <div role="button" aria-label="Thông tin về cuộc trò chuyện">i</div>
          </div>
          <div role="grid"><div role="row">Secret msg</div></div>
        </div>
      </div>
    `;
    document.documentElement.removeAttribute('data-mui-privacy');
  });

  afterEach(() => {
    vi.useRealTimers();
    document.getElementById(PRIVACY_TOAST_ID)?.remove();
    document.documentElement.removeAttribute('data-mui-privacy');
  });

  it('toggles privacy shield strictly On/Off via Option+B / Alt+B (KeyB) and tags div chat header', () => {
    let mode: PrivacyMode = 'off';
    const ctrl = createPrivacyShieldController(document, {
      isEnabled: () => true,
      getMode: () => mode,
      getBlurOnFocusLoss: () => true,
      getIdleSeconds: () => 0,
      onModeChange: (next) => {
        mode = next;
      },
    });
    ctrl.start();

    expect(document.documentElement.getAttribute('data-mui-privacy')).toBeNull();

    // Window blur does NOT enable privacy while the mode is Off (only Auto reacts to it)
    window.dispatchEvent(new Event('blur'));
    expect(document.documentElement.getAttribute('data-mui-privacy')).toBeNull();

    // Press macOS Option+B (event.code = 'KeyB', event.key = '∫') -> Privacy Shield ON + tags header + toast
    document.dispatchEvent(
      new KeyboardEvent('keydown', { key: '∫', code: 'KeyB', altKey: true, bubbles: true }),
    );
    expect(mode).toBe('on');
    expect(document.documentElement.getAttribute('data-mui-privacy')).toBe('on');
    expect(document.querySelector('.chat-header-div')?.getAttribute('data-mui-chat-header')).toBe(
      'true',
    );
    // Must NEVER tag a shared parent wrapping both center chat and right sidebar!
    expect(
      document.querySelector('[role="main"]')?.getAttribute('data-mui-chat-header'),
    ).toBeNull();
    expect(POLISH_STYLES).toContain('filter: none !important;');
    const toast = document.getElementById(PRIVACY_TOAST_ID);
    expect(toast?.getAttribute('data-visible')).toBe('true');
    expect(toast?.textContent).toBe('Privacy Shield: ON');

    // Press Option+B again -> Privacy Shield OFF
    document.dispatchEvent(
      new KeyboardEvent('keydown', { key: '∫', code: 'KeyB', altKey: true, bubbles: true }),
    );
    expect(mode).toBe('off');
    expect(document.documentElement.getAttribute('data-mui-privacy')).toBeNull();
    expect(toast?.textContent).toBe('Privacy Shield: OFF');

    // Verify CSS rules for frosted blur, sidebar-matched tooltip gray/OLED, root scrollbar removal, and auto topbar height
    expect(POLISH_STYLES).toContain('backdrop-filter: blur(var(--mui-rs-bg-blur, 0px));');
    expect(POLISH_STYLES).toContain('backdrop-filter: blur(var(--mui-ls-bg-blur, 0px));');
    expect(POLISH_STYLES).toContain('html[data-mui-plus="on"][data-mui-privacy="on"]');
    expect(POLISH_STYLES).toContain('background: rgba(36, 37, 38, 0.96);');
    expect(POLISH_STYLES).toContain(
      'html[data-mui-plus="on"][data-mui-skin]:not([data-mui-skin="native-plus"]) #mui-rail-tooltip',
    );
    expect(POLISH_STYLES).toContain('overflow: hidden !important;');
    expect(POLISH_STYLES).toContain('--header-height: var(--mui-topbar-h, 56px) !important;');

    ctrl.destroy();
    expect(document.getElementById(PRIVACY_TOAST_ID)).toBeNull();
  });

  it('NEVER tags a shared parent wrapping both center chat and right sidebar when [role="grid"] is absent', () => {
    document.body.innerHTML = `
      <div id="mount_0_0_fb">
        <div role="main">
          <div class="shared-chat-and-rs-wrapper">
            <div class="center-chat-col">
              <div class="real-chat-header">
                <h2>Sunday Detox</h2>
                <div role="button" aria-label="Thông tin về cuộc trò chuyện">i</div>
              </div>
              <div class="messages-scroll" style="overflow-y: auto;">
                <div>Message 1</div>
              </div>
              <div role="textbox" contenteditable="true"></div>
            </div>
            <div class="right-sidebar-col" data-mui-right-sidebar="true">
              <div>Thông tin về đoạn chat</div>
              <div>File phương tiện và file</div>
            </div>
          </div>
        </div>
      </div>
    `;

    const ctrl = createPrivacyShieldController(document, {
      isEnabled: () => true,
      getMode: () => 'on',
      getBlurOnFocusLoss: () => true,
      getIdleSeconds: () => 0,
      onModeChange: vi.fn(),
    });
    ctrl.start();

    expect(
      document.querySelector('.shared-chat-and-rs-wrapper')?.getAttribute('data-mui-chat-header'),
    ).toBeNull();
    expect(
      document.querySelector('.center-chat-col')?.getAttribute('data-mui-chat-header'),
    ).toBeNull();
    expect(document.querySelector('.real-chat-header')?.getAttribute('data-mui-chat-header')).toBe(
      'true',
    );
    expect(document.querySelector('.messages-scroll')?.getAttribute('data-mui-privacy-msgs')).toBe(
      'true',
    );

    ctrl.destroy();
  });
});
