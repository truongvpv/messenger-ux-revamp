// SPDX-FileCopyrightText: 2026 Judas Desloria
// SPDX-License-Identifier: MIT

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  createContextMenuController,
  findOpenContextPopovers,
} from '../../src/polish/contextMenuController';
import { createChatRowEnhancer } from '../../src/polish/chatRowEnhancer';
import { findChatRowCards, hasOpenFacebookDialogOrMenu } from '../../src/messenger/domDetector';
import { POLISH_STYLES } from '../../src/polish/polishStyles';
import { DEFAULT_SETTINGS } from '../../src/shared/settings';

const MESSENGER_DOM_WITH_MENUS = `
<div id="mount_0_0_fb">
  <div role="navigation" aria-label="Đoạn chat">
    <div role="grid" aria-label="Đoạn chat">
      <div role="row" data-testid="thread-row-1">
        <div class="link-sibling">
          <a href="/messages/t/661/">
            <span>66B NGUYỄN SĨ SÁCH</span>
          </a>
        </div>
        <div class="dots-sibling">
          <div role="button" aria-label="Menu" data-testid="three-dots-1">...</div>
        </div>
      </div>
      <div role="row" data-testid="thread-row-lazy">
        <a href="/messages/t/662/">
          <span>Lazy Hover Thread</span>
        </a>
      </div>
    </div>
  </div>

  <div role="main">
    <div role="grid" aria-label="Tin nhắn">
      <div role="row" data-testid="msg-row-vi">
        <div class="bubble" dir="auto">Chào mọi người</div>
        <div role="button" aria-label="Bày tỏ cảm xúc" data-testid="react-btn-vi">☺</div>
        <div role="button" aria-label="Trả lời">↩</div>
      </div>
      <div role="row" data-testid="msg-row-lazy-en">
        <div class="bubble" dir="auto">Lazy emote message</div>
      </div>
    </div>
    <div role="textbox" contenteditable="true" aria-label="Tin nhắn">Draft text</div>
  </div>
</div>
`;

describe('polish/contextMenuController & three-dots fix', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    document.body.innerHTML = MESSENGER_DOM_WITH_MENUS;
    window.history.replaceState({}, '', '/messages/t/661/');
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('includes sibling three-dots button inside chat card wrapper so hover stacking never covers it', () => {
    const cards = findChatRowCards(document);
    const row1 = document.querySelector<HTMLElement>('[data-testid="thread-row-1"]')!;
    const dots1 = document.querySelector<HTMLElement>('[data-testid="three-dots-1"]')!;

    expect(cards[0].card).toBe(row1);
    expect(cards[0].card.contains(dots1)).toBe(true);

    // Pressing on the "..." button does NOT squish the row card
    const enhancer = createChatRowEnhancer(document);
    enhancer.start();
    dots1.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));
    expect(row1.getAttribute('data-mui-pressing')).toBeNull();
    enhancer.destroy();
  });

  it('right-clicking a conversation row prevents default menu and clicks its native "..." button', () => {
    const dots1 = document.querySelector<HTMLElement>('[data-testid="three-dots-1"]')!;
    const dotsClickSpy = vi.fn();
    dots1.addEventListener('click', dotsClickSpy);

    const ctrl = createContextMenuController(document, () => ({ ...DEFAULT_SETTINGS }));
    ctrl.start();

    const rowLink = document.querySelector<HTMLElement>('a[href="/messages/t/661/"] span')!;
    const evt = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
    rowLink.dispatchEvent(evt);

    expect(evt.defaultPrevented).toBe(true);
    expect(dotsClickSpy).toHaveBeenCalledTimes(1);

    ctrl.destroy();
  });

  it('right-clicking a conversation row mounts lazy "..." button on hover before clicking it', () => {
    const lazyRow = document.querySelector<HTMLElement>('[data-testid="thread-row-lazy"]')!;
    const lazyDotsClick = vi.fn();

    lazyRow.addEventListener('mouseover', () => {
      if (!lazyRow.querySelector('[role="button"]')) {
        const btn = document.createElement('div');
        btn.setAttribute('role', 'button');
        btn.setAttribute('aria-label', 'Tùy chọn');
        btn.addEventListener('click', lazyDotsClick);
        lazyRow.appendChild(btn);
      }
    });

    const ctrl = createContextMenuController(document, () => ({ ...DEFAULT_SETTINGS }));
    ctrl.start();

    const evt = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
    lazyRow.querySelector('span')!.dispatchEvent(evt);

    expect(evt.defaultPrevented).toBe(true);
    vi.advanceTimersByTime(50);
    expect(lazyDotsClick).toHaveBeenCalledTimes(1);

    ctrl.destroy();
  });

  it('right-clicking a message row opens the native emote/reaction picker (VI & lazy EN)', () => {
    const reactVi = document.querySelector<HTMLElement>('[data-testid="react-btn-vi"]')!;
    const reactViSpy = vi.fn();
    reactVi.addEventListener('click', reactViSpy);

    const lazyMsg = document.querySelector<HTMLElement>('[data-testid="msg-row-lazy-en"]')!;
    const reactEnSpy = vi.fn();
    lazyMsg.addEventListener('mouseover', () => {
      if (!lazyMsg.querySelector('[aria-label="React"]')) {
        const btn = document.createElement('div');
        btn.setAttribute('role', 'button');
        btn.setAttribute('aria-label', 'React');
        btn.addEventListener('click', reactEnSpy);
        lazyMsg.appendChild(btn);
      }
    });

    const ctrl = createContextMenuController(document, () => ({ ...DEFAULT_SETTINGS }));
    ctrl.start();

    // Vietnamese already-mounted emote button
    const evtVi = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
    document.querySelector('[data-testid="msg-row-vi"] .bubble')!.dispatchEvent(evtVi);
    expect(evtVi.defaultPrevented).toBe(true);
    expect(reactViSpy).toHaveBeenCalledTimes(1);

    // English lazy-mounted emote button
    const evtEn = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
    lazyMsg.querySelector('.bubble')!.dispatchEvent(evtEn);
    expect(evtEn.defaultPrevented).toBe(true);
    vi.advanceTimersByTime(50);
    expect(reactEnSpy).toHaveBeenCalledTimes(1);

    ctrl.destroy();
  });

  describe('messages that already have reactions', () => {
    const mountMessage = (summaryLabel: string, summaryAttrs = ''): HTMLElement => {
      const row = document.createElement('div');
      row.setAttribute('role', 'row');
      row.innerHTML = `
        <div class="bubble" dir="auto">Already reacted message</div>
        <div role="button" aria-label="${summaryLabel}" ${summaryAttrs} data-testid="reaction-summary">👍 2</div>
      `;
      document.querySelector('[role="main"] [role="grid"]')!.appendChild(row);
      return row;
    };

    const rightClick = (el: Element): MouseEvent => {
      const evt = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
      el.dispatchEvent(evt);
      return evt;
    };

    it('opens the reaction picker, not the "who reacted" list, when the real React button is already mounted', () => {
      const row = mountMessage(
        'Xem ai đã bày tỏ cảm xúc về tin nhắn này',
        'aria-haspopup="dialog"',
      );
      const react = document.createElement('div');
      react.setAttribute('role', 'button');
      react.setAttribute('aria-label', 'Bày tỏ cảm xúc');
      row.appendChild(react);
      const summarySpy = vi.fn();
      const reactSpy = vi.fn();
      row.querySelector('[data-testid="reaction-summary"]')!.addEventListener('click', summarySpy);
      react.addEventListener('click', reactSpy);

      const ctrl = createContextMenuController(document, () => ({ ...DEFAULT_SETTINGS }));
      ctrl.start();
      expect(rightClick(row.querySelector('.bubble')!).defaultPrevented).toBe(true);
      vi.advanceTimersByTime(50);

      expect(summarySpy).not.toHaveBeenCalled();
      expect(reactSpy).toHaveBeenCalledTimes(1);
      ctrl.destroy();
    });

    it('waits for the lazily mounted React button instead of clicking the always-present reaction summary', () => {
      const row = mountMessage('See who reacted to this message');
      const summarySpy = vi.fn();
      const reactSpy = vi.fn();
      row.querySelector('[data-testid="reaction-summary"]')!.addEventListener('click', summarySpy);
      row.addEventListener('mouseover', () => {
        if (row.querySelector('[aria-label="React"]')) return;
        const btn = document.createElement('div');
        btn.setAttribute('role', 'button');
        btn.setAttribute('aria-label', 'React');
        btn.addEventListener('click', reactSpy);
        row.appendChild(btn);
      });

      const ctrl = createContextMenuController(document, () => ({ ...DEFAULT_SETTINGS }));
      ctrl.start();
      rightClick(row.querySelector('.bubble')!);
      vi.advanceTimersByTime(200);

      expect(summarySpy).not.toHaveBeenCalled();
      expect(reactSpy).toHaveBeenCalledTimes(1);
      ctrl.destroy();
    });

    it('never treats a button that opens a dialog as the reaction picker trigger, whatever its label says', () => {
      const row = mountMessage('Cảm xúc', 'aria-haspopup="dialog"');
      const summarySpy = vi.fn();
      row.querySelector('[data-testid="reaction-summary"]')!.addEventListener('click', summarySpy);

      const ctrl = createContextMenuController(document, () => ({ ...DEFAULT_SETTINGS }));
      ctrl.start();
      rightClick(row.querySelector('.bubble')!);
      vi.advanceTimersByTime(200);

      expect(summarySpy).not.toHaveBeenCalled();
      ctrl.destroy();
    });

    it('still prefers the popup-menu trigger when several buttons match', () => {
      const row = mountMessage('2 cảm xúc');
      const react = document.createElement('div');
      react.setAttribute('role', 'button');
      react.setAttribute('aria-label', 'Bày tỏ cảm xúc');
      react.setAttribute('aria-haspopup', 'menu');
      row.appendChild(react);
      const summarySpy = vi.fn();
      const reactSpy = vi.fn();
      row.querySelector('[data-testid="reaction-summary"]')!.addEventListener('click', summarySpy);
      react.addEventListener('click', reactSpy);

      const ctrl = createContextMenuController(document, () => ({ ...DEFAULT_SETTINGS }));
      ctrl.start();
      rightClick(row.querySelector('.bubble')!);
      vi.advanceTimersByTime(50);

      expect(summarySpy).not.toHaveBeenCalled();
      expect(reactSpy).toHaveBeenCalledTimes(1);
      ctrl.destroy();
    });
  });

  it('preserves native browser context menu on composer, Shift+right-click, and selected text', () => {
    const reactVi = document.querySelector<HTMLElement>('[data-testid="react-btn-vi"]')!;
    const reactViSpy = vi.fn();
    reactVi.addEventListener('click', reactViSpy);

    const ctrl = createContextMenuController(document, () => ({ ...DEFAULT_SETTINGS }));
    ctrl.start();

    // 1. Composer textbox -> do NOT intercept
    const composer = document.querySelector<HTMLElement>('[role="textbox"]')!;
    const evtComposer = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
    composer.dispatchEvent(evtComposer);
    expect(evtComposer.defaultPrevented).toBe(false);

    // 2. Shift + right-click -> escape hatch, do NOT intercept
    const bubble = document.querySelector<HTMLElement>('[data-testid="msg-row-vi"] .bubble')!;
    const evtShift = new MouseEvent('contextmenu', {
      bubbles: true,
      cancelable: true,
      shiftKey: true,
    });
    bubble.dispatchEvent(evtShift);
    expect(evtShift.defaultPrevented).toBe(false);

    // 3. Text selected -> allow Copy menu
    vi.spyOn(window, 'getSelection').mockReturnValue({
      toString: () => 'Chào mọi người',
    } as unknown as Selection);
    const evtSel = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
    bubble.dispatchEvent(evtSel);
    expect(evtSel.defaultPrevented).toBe(false);
    expect(reactViSpy).not.toHaveBeenCalled();

    ctrl.destroy();
  });

  it('triggers emote picker on live FB message DOM that does NOT use [role="grid"]/[role="row"]', () => {
    document.body.innerHTML = `
      <div role="main">
        <div class="chat-header"><a href="/u/">Header</a></div>
        <div class="messages-scroller">
          <div class="msg-wrapper">
            <div class="msg-bubble" dir="auto">Tin nhắn không dùng role=grid</div>
            <div class="hover-actions">
              <div role="button" aria-label="Bày tỏ cảm xúc về tin nhắn này" data-testid="vi-long-react">☺</div>
              <div role="button" aria-label="Trả lời">↩</div>
              <div role="button" aria-label="Xem thêm">⋮</div>
            </div>
          </div>
          <div class="msg-wrapper-2">
            <div class="msg-bubble-2" dir="auto">Fallback next to Reply</div>
            <div class="hover-actions-2">
              <div role="button" aria-label="Some Unknown FB Label" data-testid="sibling-react">☺</div>
              <div role="button" aria-label="Trả lời">↩</div>
            </div>
          </div>
        </div>
        <div role="textbox" contenteditable="true"></div>
      </div>
    `;

    const longReactSpy = vi.fn();
    document
      .querySelector('[data-testid="vi-long-react"]')!
      .addEventListener('click', longReactSpy);

    const siblingReactSpy = vi.fn();
    document
      .querySelector('[data-testid="sibling-react"]')!
      .addEventListener('click', siblingReactSpy);

    const ctrl = createContextMenuController(document, () => ({ ...DEFAULT_SETTINGS }));
    ctrl.start();

    const evt1 = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientY: 200 });
    document.querySelector('.msg-bubble')!.dispatchEvent(evt1);
    expect(evt1.defaultPrevented).toBe(true);
    expect(longReactSpy).toHaveBeenCalledTimes(1);

    const evt2 = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientY: 260 });
    document.querySelector('.msg-bubble-2')!.dispatchEvent(evt2);
    expect(evt2.defaultPrevented).toBe(true);
    expect(siblingReactSpy).toHaveBeenCalledTimes(1);

    ctrl.destroy();
  });

  it('keeps collapsed "..." anchor revealed while menu stays open and cleans up when menu closes', () => {
    document.documentElement.setAttribute('data-mui-left-collapsed', 'true');
    const dotsWrap = document.querySelector<HTMLElement>('.dots-sibling')!;
    dotsWrap.setAttribute('data-mui-left-hide-collapsed', 'true');

    const dotsBtn = document.querySelector<HTMLElement>('[data-testid="three-dots-1"]')!;
    const clickSpy = vi.fn();
    dotsBtn.addEventListener('click', clickSpy);

    const ctrl = createContextMenuController(document, () => ({ ...DEFAULT_SETTINGS }));
    ctrl.start();

    const avatarSpan = document.querySelector<HTMLElement>('a[href="/messages/t/661/"] span')!;
    avatarSpan.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));

    expect(clickSpy).toHaveBeenCalledTimes(1);
    expect(dotsWrap.getAttribute('data-mui-temp-reveal')).toBe('true');

    // Still anchored after 500ms while user reads the menu (does NOT vanish at 60ms!)
    vi.advanceTimersByTime(500);
    expect(dotsWrap.getAttribute('data-mui-temp-reveal')).toBe('true');

    // Cleans up when user presses Escape or clicks outside to dismiss the menu
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(dotsWrap.getAttribute('data-mui-temp-reveal')).toBeNull();

    document.documentElement.removeAttribute('data-mui-left-collapsed');
    ctrl.destroy();
  });

  it('enforces a single open menu at a time, dismisses message 3-dots menu on click outside, and animates ghost exit', () => {
    const ctrl = createContextMenuController(document, () => ({ ...DEFAULT_SETTINGS }));
    ctrl.start();

    // Simulate an already-open message 3-dots menu ([role="menu"]) that closes on Escape
    const msgMenu = document.createElement('div');
    msgMenu.setAttribute('role', 'menu');
    msgMenu.innerHTML = '<div>Gỡ</div><div>Chuyển tiếp</div><div>Ghim</div>';
    msgMenu.getBoundingClientRect = () =>
      ({
        width: 180,
        height: 140,
        top: 200,
        left: 400,
        right: 580,
        bottom: 340,
        x: 400,
        y: 200,
        toJSON: () => ({}),
      }) as DOMRect;
    msgMenu.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') msgMenu.remove();
    });
    document.body.appendChild(msgMenu);

    // 1. Clicking outside on empty main area immediately dismisses the message 3-dots menu + spawns animated exit ghost
    document
      .querySelector('[role="main"]')!
      .dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0 }));
    expect(msgMenu.isConnected).toBe(false);
    const ghost = document.querySelector<HTMLElement>('[data-mui-popover-ghost="true"]');
    expect(ghost).not.toBeNull();
    expect(ghost?.getAttribute('data-mui-ghost-out')).toBe('true');

    // Ghost cleans up automatically after 150ms
    vi.advanceTimersByTime(170);
    expect(document.querySelector('[data-mui-popover-ghost="true"]')).toBeNull();

    // 2. Right-clicking a conversation while another menu is open dismisses old menu FIRST before opening new one
    const oldMenu = document.createElement('div');
    oldMenu.setAttribute('role', 'menu');
    oldMenu.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') oldMenu.remove();
    });
    document.body.appendChild(oldMenu);

    const dots1 = document.querySelector<HTMLElement>('[data-testid="three-dots-1"]')!;
    const dotsClickSpy = vi.fn();
    dots1.addEventListener('click', dotsClickSpy);

    const rowLink = document.querySelector<HTMLElement>('a[href="/messages/t/661/"] span')!;
    rowLink.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));

    expect(oldMenu.isConnected).toBe(false);
    expect(dotsClickSpy).not.toHaveBeenCalled();
    vi.advanceTimersByTime(40);
    expect(dotsClickSpy).toHaveBeenCalledTimes(1);

    ctrl.destroy();
  });

  it('leaves open Facebook menus alone when right-click menus are turned off', () => {
    const ctrl = createContextMenuController(document, () => ({
      ...DEFAULT_SETTINGS,
      rightClickMenus: false,
    }));
    ctrl.start();

    const menu = document.createElement('div');
    menu.setAttribute('role', 'menu');
    menu.innerHTML = '<div>Gỡ</div>';
    const onEscape = vi.fn();
    menu.addEventListener('keydown', onEscape);
    document.body.appendChild(menu);

    const main = document.querySelector('[role="main"]')!;
    main.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0 }));
    main.dispatchEvent(new MouseEvent('click', { bubbles: true, button: 0 }));
    expect(onEscape).not.toHaveBeenCalled();

    // Facebook closing the menu by itself plays no extension animation either
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    menu.remove();
    vi.advanceTimersByTime(20);
    expect(document.querySelector('[data-mui-popover-ghost="true"]')).toBeNull();

    ctrl.destroy();
  });

  it('NEVER treats inline message [role="toolbar"] inside [role="main"] or 0x0 hidden menus as open popovers (prevents Escape teleport-to-bottom on click)', () => {
    const ctrl = createContextMenuController(document, () => ({ ...DEFAULT_SETTINGS }));
    ctrl.start();

    // Simulate real browser layout engine (body has width > 0)
    const origBodyRect = document.body.getBoundingClientRect;
    document.body.getBoundingClientRect = () =>
      ({
        width: 1440,
        height: 900,
        top: 0,
        left: 0,
        right: 1440,
        bottom: 900,
        x: 0,
        y: 0,
        toJSON: () => ({}),
      }) as DOMRect;

    try {
      // 1. Inline hover toolbar inside [role="main"] containing a "Bày tỏ cảm xúc" button
      const inlineToolbar = document.createElement('div');
      inlineToolbar.setAttribute('role', 'toolbar');
      inlineToolbar.setAttribute('aria-label', 'Bày tỏ cảm xúc');
      inlineToolbar.innerHTML =
        '<button aria-label="Bày tỏ cảm xúc">☺</button><button aria-label="Trả lời">↩</button>';
      inlineToolbar.getBoundingClientRect = () =>
        ({
          width: 120,
          height: 36,
          top: 200,
          left: 500,
          right: 620,
          bottom: 236,
          x: 500,
          y: 200,
          toJSON: () => ({}),
        }) as DOMRect;
      document.querySelector('[role="main"]')!.appendChild(inlineToolbar);

      // 2. Hidden 0x0 [role="menu"] stub left in DOM by Facebook
      const zeroMenu = document.createElement('div');
      zeroMenu.setAttribute('role', 'menu');
      zeroMenu.getBoundingClientRect = () =>
        ({
          width: 0,
          height: 0,
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          x: 0,
          y: 0,
          toJSON: () => ({}),
        }) as DOMRect;
      document.body.appendChild(zeroMenu);

      const globalEscapeSpy = vi.fn();
      window.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') globalEscapeSpy();
      });
      document.body.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') globalEscapeSpy();
      });

      // Clicking inside the chat pane MUST NOT fire any synthetic Escape!
      document
        .querySelector('[role="main"]')!
        .dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0 }));
      expect(globalEscapeSpy).not.toHaveBeenCalled();
    } finally {
      document.body.getBoundingClientRect = origBodyRect;
      ctrl.destroy();
    }
  });

  it('deduplicates nested emote dialog+toolbar popovers, preserves __fb-dark-mode on exit ghost, strips enter animation attributes, and never overlaps a still-visible popover', () => {
    const ctrl = createContextMenuController(document, () => ({ ...DEFAULT_SETTINGS }));
    ctrl.start();

    const darkThemeHost = document.createElement('div');
    darkThemeHost.className = '__fb-dark-mode';

    // Facebook nests [role="toolbar"] inside [role="dialog"] for reaction pickers
    const emoteDialog = document.createElement('div');
    emoteDialog.setAttribute('role', 'dialog');
    emoteDialog.setAttribute('aria-label', 'Bày tỏ cảm xúc');
    emoteDialog.setAttribute('data-mui-emote-popover', 'true');
    emoteDialog.innerHTML = `
      <div role="toolbar" aria-label="Bày tỏ cảm xúc" data-mui-emote-popover="true">
        <button aria-label="Thích">👍</button>
        <button aria-label="Yêu thích">❤️</button>
        <button aria-label="Haha">😆</button>
        <button aria-label="Wow">😮</button>
      </div>
    `;
    emoteDialog.getBoundingClientRect = () =>
      ({
        width: 240,
        height: 48,
        top: 300,
        left: 420,
        right: 660,
        bottom: 348,
        x: 420,
        y: 300,
        toJSON: () => ({}),
      }) as DOMRect;
    const innerToolbar = emoteDialog.querySelector<HTMLElement>('[role="toolbar"]')!;
    innerToolbar.getBoundingClientRect = () =>
      ({
        width: 236,
        height: 44,
        top: 302,
        left: 422,
        right: 658,
        bottom: 346,
        x: 422,
        y: 302,
        toJSON: () => ({}),
      }) as DOMRect;

    emoteDialog.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') emoteDialog.remove();
    });
    darkThemeHost.appendChild(emoteDialog);
    document.body.appendChild(darkThemeHost);

    // Dismiss by clicking outside
    document
      .querySelector('[role="main"]')!
      .dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0 }));

    expect(emoteDialog.isConnected).toBe(false);
    // Must spawn STRICTLY ONE ghost (not two overlapping ghosts for dialog + inner toolbar!)
    const ghosts = document.querySelectorAll<HTMLElement>('[data-mui-popover-ghost="true"]');
    expect(ghosts).toHaveLength(1);
    const ghost = ghosts[0];
    expect(ghost.classList.contains('__fb-dark-mode')).toBe(true);
    expect(ghost.style.boxSizing).toBe('border-box');
    expect(ghost.getAttribute('data-mui-emote-popover')).toBeNull();
    expect(ghost.querySelector('[data-mui-emote-popover]')).toBeNull();
    expect(ghost.getAttribute('data-mui-ghost-out')).toBe('true');

    vi.advanceTimersByTime(200);
    expect(document.querySelector('[data-mui-popover-ghost="true"]')).toBeNull();

    ctrl.destroy();
  });

  it('cleanly toggles closed (without re-opening/flickering) when right-clicking the SAME message again, even if Facebook closes the popup on right pointerdown/mousedown right before contextmenu', () => {
    const ctrl = createContextMenuController(document, () => ({ ...DEFAULT_SETTINGS }));
    ctrl.start();

    const msgBubble = document.querySelector<HTMLElement>('[data-testid="msg-row-vi"] .bubble')!;
    const reactBtn = document.querySelector<HTMLElement>('[data-testid="react-btn-vi"]')!;

    const pickerRef: { el: HTMLDivElement | null } = { el: null };
    const reactClickSpy = vi.fn(() => {
      if (pickerRef.el?.isConnected) {
        pickerRef.el.remove();
        pickerRef.el = null;
        return;
      }
      const dlg = document.createElement('div');
      dlg.setAttribute('role', 'dialog');
      dlg.setAttribute('aria-label', 'Bày tỏ cảm xúc');
      dlg.innerHTML = '<button aria-label="Thích">👍</button>';
      dlg.getBoundingClientRect = () =>
        ({
          width: 220,
          height: 46,
          top: 200,
          left: 380,
          right: 600,
          bottom: 246,
          x: 380,
          y: 200,
          toJSON: () => ({}),
        }) as DOMRect;
      dlg.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
          dlg.remove();
          pickerRef.el = null;
        }
      });
      document.body.appendChild(dlg);
      pickerRef.el = dlg;
    });
    reactBtn.addEventListener('click', reactClickSpy);

    // 1. First right-click opens emote picker
    msgBubble.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 2 }));
    msgBubble.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    expect(reactClickSpy).toHaveBeenCalledTimes(1);
    expect(pickerRef.el?.isConnected).toBe(true);

    // 2. Second right-click on the SAME message (macOS Chrome order: pointerdown btn=2 -> FB mousedown closes -> contextmenu)
    msgBubble.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 2 }));
    // Simulate Facebook closing picker on mousedown right before contextmenu fires
    pickerRef.el?.remove();
    pickerRef.el = null;
    msgBubble.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    vi.advanceTimersByTime(100);

    // Must NOT re-click reactBtn (still 1 call total!) and picker stays closed with single smooth ghost
    expect(reactClickSpy).toHaveBeenCalledTimes(1);
    expect(pickerRef.el).toBeNull();
    expect(document.querySelectorAll('[data-mui-popover-ghost="true"]')).toHaveLength(1);

    vi.advanceTimersByTime(200);
    expect(document.querySelector('[data-mui-popover-ghost="true"]')).toBeNull();

    ctrl.destroy();
  });

  it('handles real E2EE [role="article"] 11-level nested text, p3[hidden=""] close without delayed zombie ghost, and async React Escape without double-toggling', async () => {
    // Build Facebook's exact live E2EE DOM: [role="article"] -> [data-scope="messages_table"] -> 11 nested divs -> text
    // + sibling [role="toolbar"][aria-label="Message actions"] containing React & More triggers with aria-haspopup="menu"
    document.body.innerHTML = `
      <div role="main">
        <div role="log">
          <div role="article" data-testid="e2ee-article-a">
            <div data-scope="messages_table" tabindex="-1">
              <div><div><div><div><div><div><div><div><div>
                <span dir="auto"><div dir="auto" data-testid="e2ee-text-a">testing shi</div></span>
              </div></div></div></div></div></div></div></div></div>
              <div aria-hidden="true" aria-label="Message actions" role="toolbar">
                <div role="button" aria-label="React with an emoji" aria-haspopup="menu" aria-expanded="false" data-testid="e2ee-react-a">☺</div>
                <div role="button" aria-label="Reply to this message">↩</div>
                <div role="button" aria-label="More actions for message" aria-haspopup="menu" aria-expanded="false" data-testid="e2ee-more-a">⋮</div>
              </div>
            </div>
          </div>
          <div role="article" data-testid="e2ee-article-b">
            <div data-scope="messages_table" tabindex="-1">
              <div><div><div><div><div><div><div><div><div>
                <span dir="auto"><div dir="auto" data-testid="e2ee-text-b">second msg</div></span>
              </div></div></div></div></div></div></div></div></div>
              <div aria-hidden="true" aria-label="Message actions" role="toolbar">
                <div role="button" aria-label="React with an emoji" aria-haspopup="menu" aria-expanded="false" data-testid="e2ee-react-b">☺</div>
              </div>
            </div>
          </div>
        </div>
        <div role="textbox" contenteditable="true"></div>
      </div>
    `;

    // Portal matching real Facebook: __fb-dark-mode (with inline CSS vars) -> p3 (toggled via hidden="") -> [role="menu"]
    const themeRoot = document.createElement('div');
    themeRoot.className = '__fb-dark-mode';
    themeRoot.style.setProperty('--primary-icon', '#e4e6eb');
    const portalWrapper = document.createElement('div');
    portalWrapper.setAttribute('hidden', '');
    const emoteMenu = document.createElement('div');
    emoteMenu.setAttribute('role', 'menu');
    emoteMenu.setAttribute('aria-label', 'Messages reactions');
    emoteMenu.setAttribute('aria-orientation', 'horizontal');
    emoteMenu.innerHTML =
      '<div role="menuitemradio">❤️</div><div role="button" aria-label="Show more emojis">+</div>';
    emoteMenu.getBoundingClientRect = () =>
      ({
        width: 288,
        height: 52,
        top: 657,
        left: 338,
        right: 626,
        bottom: 709,
        x: 338,
        y: 657,
        toJSON: () => ({}),
      }) as DOMRect;
    portalWrapper.appendChild(emoteMenu);
    themeRoot.appendChild(portalWrapper);
    document.body.appendChild(themeRoot);

    const reactA = document.querySelector<HTMLElement>('[data-testid="e2ee-react-a"]')!;
    const textA = document.querySelector<HTMLElement>('[data-testid="e2ee-text-a"]')!;
    const fakePointerDownSpy = vi.fn();
    reactA.addEventListener('pointerdown', fakePointerDownSpy);

    const reactAClickSpy = vi.fn(() => {
      const isOpen = reactA.getAttribute('aria-expanded') === 'true';
      if (isOpen) {
        reactA.setAttribute('aria-expanded', 'false');
        portalWrapper.setAttribute('hidden', '');
      } else {
        reactA.setAttribute('aria-expanded', 'true');
        portalWrapper.removeAttribute('hidden');
      }
    });
    reactA.addEventListener('click', reactAClickSpy);

    // Simulate Facebook's ASYNC React 18 Escape close (sets p3[hidden=""] via microtask, NOT synchronously!)
    emoteMenu.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        queueMicrotask(() => {
          reactA.setAttribute('aria-expanded', 'false');
          portalWrapper.setAttribute('hidden', '');
        });
      }
    });

    const ctrl = createContextMenuController(document, () => ({ ...DEFAULT_SETTINGS }));
    ctrl.start();

    // 1. Right-click 11-level-deep E2EE text opens emote picker with plain click() (NO fake pointerdown!)
    const ctxEvt = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
    textA.dispatchEvent(ctxEvt);
    expect(ctxEvt.defaultPrevented).toBe(true);
    expect(reactAClickSpy).toHaveBeenCalledTimes(1);
    expect(fakePointerDownSpy).not.toHaveBeenCalled();
    expect(reactA.getAttribute('aria-expanded')).toBe('true');
    expect(findOpenContextPopovers(document)).toHaveLength(1);
    expect(hasOpenFacebookDialogOrMenu(document, null)).toBe(true);

    // 2. Left-click outside -> sends Escape, NEVER calls reactA.click() fallback even though Escape is async!
    document
      .querySelector('[role="main"]')!
      .dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0 }));
    await Promise.resolve();
    await Promise.resolve();

    expect(reactAClickSpy).toHaveBeenCalledTimes(1); // Still 1! Never double-toggled back open!
    expect(reactA.getAttribute('aria-expanded')).toBe('false');
    expect(portalWrapper.hasAttribute('hidden')).toBe(true);
    expect(findOpenContextPopovers(document)).toHaveLength(0);
    expect(hasOpenFacebookDialogOrMenu(document, null)).toBe(false);

    // Targeted attribute observer caught p3[hidden=""] immediately and spawned 1 clean bottom-origin ghost
    const ghosts = document.querySelectorAll<HTMLElement>('[data-mui-popover-ghost="true"]');
    expect(ghosts).toHaveLength(1);
    expect(ghosts[0].getAttribute('data-mui-ghost-origin')).toBe('bottom');
    expect(ghosts[0].classList.contains('__fb-dark-mode')).toBe(true);
    expect(ghosts[0].style.getPropertyValue('--primary-icon')).toBe('#e4e6eb');
    expect(ghosts[0].style.boxSizing).toBe('border-box');

    vi.advanceTimersByTime(150);
    expect(document.querySelector('[data-mui-popover-ghost="true"]')).toBeNull();

    ctrl.destroy();
  });

  it('never inverts open/close state when repeatedly left-clicking the native React button, and discards stale pending ghosts after 80ms', async () => {
    document.body.innerHTML = `
      <div role="main">
        <div role="article">
          <div data-scope="messages_table">
            <div dir="auto" class="bubble">hello</div>
            <div role="toolbar" aria-label="Message actions">
              <div role="button" aria-label="React with an emoji" aria-haspopup="menu" aria-expanded="false" data-testid="native-react">
                <svg><path data-testid="native-react-svg" /></svg>
              </div>
            </div>
          </div>
        </div>
      </div>
    `;

    const wrapper = document.createElement('div');
    wrapper.setAttribute('hidden', '');
    const menu = document.createElement('div');
    menu.setAttribute('role', 'menu');
    menu.setAttribute('aria-label', 'Messages reactions');
    menu.setAttribute('aria-orientation', 'horizontal');
    menu.getBoundingClientRect = () =>
      ({
        width: 288,
        height: 52,
        top: 400,
        left: 300,
        right: 588,
        bottom: 452,
        x: 300,
        y: 400,
        toJSON: () => ({}),
      }) as DOMRect;
    wrapper.appendChild(menu);
    document.body.appendChild(wrapper);

    const reactBtn = document.querySelector<HTMLElement>('[data-testid="native-react"]')!;
    const reactSvg = document.querySelector<Element>('[data-testid="native-react-svg"]')!;
    const escapeSpy = vi.fn();
    menu.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        escapeSpy();
        reactBtn.setAttribute('aria-expanded', 'false');
        wrapper.setAttribute('hidden', '');
      }
    });
    reactBtn.addEventListener('click', () => {
      const open = reactBtn.getAttribute('aria-expanded') === 'true';
      reactBtn.setAttribute('aria-expanded', open ? 'false' : 'true');
      if (open) wrapper.setAttribute('hidden', '');
      else wrapper.removeAttribute('hidden');
    });

    const ctrl = createContextMenuController(document, () => ({ ...DEFAULT_SETTINGS }));
    ctrl.start();

    const simulateLeftClick = (el: Element): void => {
      el.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0 }));
      el.dispatchEvent(new MouseEvent('click', { bubbles: true, button: 0 }));
    };

    // Click 1 (clicking inner SVG <path>) -> OPEN
    simulateLeftClick(reactSvg);
    expect(reactBtn.getAttribute('aria-expanded')).toBe('true');
    expect(findOpenContextPopovers(document)).toHaveLength(1);

    // Click 2 -> MUST close cleanly WITHOUT synthetic Escape on pointerdown!
    simulateLeftClick(reactSvg);
    await Promise.resolve();
    expect(escapeSpy).not.toHaveBeenCalled();
    expect(reactBtn.getAttribute('aria-expanded')).toBe('false');
    expect(findOpenContextPopovers(document)).toHaveLength(0);
    expect(document.querySelectorAll('[data-mui-popover-ghost="true"]')).toHaveLength(1);

    vi.advanceTimersByTime(150);
    expect(document.querySelector('[data-mui-popover-ghost="true"]')).toBeNull();

    // Click 3 -> OPEN again
    simulateLeftClick(reactSvg);
    expect(reactBtn.getAttribute('aria-expanded')).toBe('true');

    // Drag-cancel test: pointerdown on expanded trigger without releasing click -> after 100ms,
    // pending snapshot is silently discarded; closing MUCH later at 250ms must NOT spawn a delayed zombie ghost!
    reactSvg.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0 }));
    vi.advanceTimersByTime(100);
    expect(document.querySelector('[data-mui-popover-ghost="true"]')).toBeNull();
    wrapper.setAttribute('hidden', '');
    await Promise.resolve();
    expect(document.querySelector('[data-mui-popover-ghost="true"]')).toBeNull();

    ctrl.destroy();
  });

  it('recognizes native-opened emote picker on right-click same message (closes cleanly), switches cleanly between Message A -> Message B, and switches from 3-dots More menu to emote picker on the same message', () => {
    document.body.innerHTML = `
      <div role="main">
        <div role="article" data-testid="art-a">
          <div data-scope="messages_table">
            <div dir="auto" data-testid="txt-a">Message A</div>
            <div role="toolbar" aria-label="Message actions">
              <div role="button" aria-label="React with an emoji" aria-haspopup="menu" aria-expanded="false" data-testid="react-a">☺</div>
              <div role="button" aria-label="More actions for message" aria-haspopup="menu" aria-expanded="false" data-testid="more-a">⋮</div>
            </div>
          </div>
        </div>
        <div role="article" data-testid="art-b">
          <div data-scope="messages_table">
            <div dir="auto" data-testid="txt-b">Message B</div>
            <div role="toolbar" aria-label="Message actions">
              <div role="button" aria-label="React with an emoji" aria-haspopup="menu" aria-expanded="false" data-testid="react-b">☺</div>
            </div>
          </div>
        </div>
      </div>
    `;

    const txtA = document.querySelector<HTMLElement>('[data-testid="txt-a"]')!;
    const txtB = document.querySelector<HTMLElement>('[data-testid="txt-b"]')!;
    const reactA = document.querySelector<HTMLElement>('[data-testid="react-a"]')!;
    const moreA = document.querySelector<HTMLElement>('[data-testid="more-a"]')!;
    const reactB = document.querySelector<HTMLElement>('[data-testid="react-b"]')!;

    let activeMenu: HTMLElement | null = null;
    let activeOwner: HTMLElement | null = null;
    const closeActive = (): void => {
      if (activeMenu?.isConnected) activeMenu.remove();
      activeMenu = null;
      if (activeOwner) activeOwner.setAttribute('aria-expanded', 'false');
      activeOwner = null;
    };
    const openFor = (owner: HTMLElement, nested = false): void => {
      closeActive();
      owner.setAttribute('aria-expanded', 'true');
      const m = document.createElement('div');
      m.setAttribute('role', 'menu');
      m.innerHTML = nested
        ? '<div role="menu" aria-label="More actions"><div>Remove</div></div>'
        : '<div>❤️</div>';
      m.getBoundingClientRect = () =>
        ({
          width: 200,
          height: 50,
          top: 300,
          left: 300,
          right: 500,
          bottom: 350,
          x: 300,
          y: 300,
          toJSON: () => ({}),
        }) as DOMRect;
      m.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') closeActive();
      });
      document.body.appendChild(m);
      activeMenu = m;
      activeOwner = owner;
    };

    const reactASpy = vi.fn(() => openFor(reactA));
    const reactBSpy = vi.fn(() => openFor(reactB));
    reactA.addEventListener('click', reactASpy);
    reactB.addEventListener('click', reactBSpy);
    moreA.addEventListener('click', () => openFor(moreA, true));

    const ctrl = createContextMenuController(document, () => ({ ...DEFAULT_SETTINGS }));
    ctrl.start();

    // 1. Open A natively via React button (NOT right-click), then right-click A's text bubble
    // (simulating FB closing menu on mousedown before contextmenu) -> must toggle CLOSED, NOT reopen!
    reactA.click();
    expect(reactASpy).toHaveBeenCalledTimes(1);
    txtA.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 2 }));
    closeActive(); // FB native mousedown closes it
    txtA.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    vi.advanceTimersByTime(60);
    expect(reactASpy).toHaveBeenCalledTimes(1);
    expect(activeMenu).toBeNull();

    // 2. Right-click A (opens A), then right-click B (closes A and opens B)
    txtA.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 2 }));
    txtA.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    expect(reactASpy).toHaveBeenCalledTimes(2);
    expect(activeOwner).toBe(reactA);

    txtB.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 2 }));
    closeActive();
    txtB.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    vi.advanceTimersByTime(50);
    expect(reactBSpy).toHaveBeenCalledTimes(1);
    expect(activeOwner).toBe(reactB);

    // 3. Open A's nested 3-dots ("More actions") menu: findOpenContextPopovers deduplicates nested [role="menu"],
    // and right-clicking A switches from 3-dots menu to A's emote picker!
    moreA.click();
    expect(findOpenContextPopovers(document)).toHaveLength(1);
    expect(POLISH_STYLES).toContain('[role="menu"] [role="menu"]');

    txtA.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 2 }));
    closeActive();
    txtA.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    vi.advanceTimersByTime(50);
    expect(reactASpy).toHaveBeenCalledTimes(3);
    expect(activeOwner).toBe(reactA);

    ctrl.destroy();
  });

  const rightClick = (el: Element) =>
    el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));

  // A Messenger trigger: each click toggles it, and its popup may take a while to appear
  const toggler = (el: Element) =>
    el.addEventListener('click', () =>
      el.setAttribute('aria-expanded', String(el.getAttribute('aria-expanded') !== 'true')),
    );

  it('closes a popup that is still loading before opening another one', () => {
    document.body.innerHTML = `
      <div role="main">
        ${['a', 'b']
          .map(
            (id) => `<div role="article"><div dir="auto" id="text-${id}">${id}</div>
              <div role="button" id="react-${id}" aria-label="React with an emoji"
                aria-haspopup="menu" aria-expanded="false">s</div></div>`,
          )
          .join('')}
      </div>`;
    const a = document.getElementById('react-a')!;
    const b = document.getElementById('react-b')!;
    toggler(a);
    toggler(b);
    const ctrl = createContextMenuController(document, () => ({ ...DEFAULT_SETTINGS }));
    ctrl.start();

    rightClick(document.getElementById('text-a')!);
    vi.advanceTimersByTime(200);
    rightClick(document.getElementById('text-b')!);
    vi.advanceTimersByTime(200);

    expect([a.getAttribute('aria-expanded'), b.getAttribute('aria-expanded')]).toEqual([
      'false',
      'true',
    ]);

    // Right-clicking the same message again only closes it
    rightClick(document.getElementById('text-b')!);
    vi.advanceTimersByTime(200);
    expect(b.getAttribute('aria-expanded')).toBe('false');
    ctrl.destroy();
  });

  it('opens the "add reaction" button of a message whose hover bar has no react button', () => {
    // messenger.com community chats: once a message has reactions, its bar is only Reply and More
    document.body.innerHTML = `
      <div role="main"><div role="article">
        <div dir="auto" id="text">hello</div>
        <div role="toolbar">
          <div role="button" aria-label="Reply to this message">r</div>
          <div role="button" aria-label="More actions for message" aria-haspopup="menu">m</div>
        </div>
        <div>
          <div><span><div role="button" id="pill"><img alt="x" /><span>1</span></div></span></div>
          <div><span><div role="button" id="add" aria-label="React with an emoji"
            aria-haspopup="dialog" aria-expanded="false"><svg></svg></div></span></div>
        </div>
      </div></div>`;
    const pill = vi.fn();
    const add = document.getElementById('add')!;
    document.getElementById('pill')!.addEventListener('click', pill);
    toggler(add);
    const ctrl = createContextMenuController(document, () => ({ ...DEFAULT_SETTINGS }));
    ctrl.start();

    rightClick(document.getElementById('text')!);
    vi.advanceTimersByTime(300);

    expect(add.getAttribute('aria-expanded')).toBe('true');
    expect(pill).not.toHaveBeenCalled();
    ctrl.destroy();
  });

  it('never presses another button of a row that has no "..." menu', () => {
    document.body.innerHTML = `
      <div role="navigation"><div role="grid"><div role="row">
        <a href="/messages/requests/t/5/">Someone</a>
        <div role="button" aria-label="Mark as read">r</div>
        <div role="button" aria-label="Delete" id="delete">d</div>
      </div></div></div>`;
    const remove = vi.fn();
    document.getElementById('delete')!.addEventListener('click', remove);
    const ctrl = createContextMenuController(document, () => ({ ...DEFAULT_SETTINGS }));
    ctrl.start();

    rightClick(document.querySelector('a')!);
    vi.advanceTimersByTime(300);

    expect(remove).not.toHaveBeenCalled();
    ctrl.destroy();
  });
});

describe('polish/contextMenuController: a right-click popup opens at the cursor', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    document.body.innerHTML = MESSENGER_DOM_WITH_MENUS;
    window.history.replaceState({}, '', '/messages/t/661/');
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  /** A popup the way the page mounts one: in a positioned layer next to its button, not at the cursor. */
  const popupFor = (testid: string, width: number, height: number) => {
    const layer = document.createElement('div');
    layer.style.position = 'absolute';
    const menu = document.createElement('div');
    menu.setAttribute('role', 'menu');
    menu.innerHTML = '<div role="menuitem">x</div>';
    layer.appendChild(menu);
    const moved = (name: string) => parseFloat(layer.style.getPropertyValue(name)) || 0;
    menu.getBoundingClientRect = () => {
      const left = 40 + moved('--mui-cursor-dx');
      const top = 60 + moved('--mui-cursor-dy');
      return { width, height, left, top, right: left + width, bottom: top + height } as DOMRect;
    };
    document
      .querySelector(`[data-testid="${testid}"]`)!
      .addEventListener('click', () => document.body.appendChild(layer));
    return { layer, menu };
  };

  const rightClick = (selector: string, clientX: number, clientY: number) => {
    const controller = createContextMenuController(document, () => ({ ...DEFAULT_SETTINGS }));
    controller.start();
    document
      .querySelector(selector)!
      .dispatchEvent(
        new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX, clientY }),
      );
    vi.advanceTimersByTime(100);
    return controller;
  };
  const at = (menu: HTMLElement) => {
    const { left, top } = menu.getBoundingClientRect();
    return [left, top];
  };

  it('puts the corner of a chat menu at the cursor', () => {
    const { menu } = popupFor('three-dots-1', 340, 320);
    const controller = rightClick('a[href="/messages/t/661/"] span', 200, 150);
    expect(at(menu)).toEqual([200, 150]);
    controller.destroy();
  });

  it('turns the chat menu back into the window near its right and bottom edges', () => {
    const { menu } = popupFor('three-dots-1', 340, 320);
    const controller = rightClick('a[href="/messages/t/661/"] span', 1000, 740);
    expect(at(menu)).toEqual([660, 420]);
    controller.destroy();
  });

  it('centres the reaction picker just above the cursor', () => {
    const { menu } = popupFor('react-btn-vi', 288, 52);
    const controller = rightClick('[data-testid="msg-row-vi"] .bubble', 500, 400);
    expect(at(menu)).toEqual([356, 340]);
    controller.destroy();
  });

  it('lets the layer go once its popup closes, so the next one opens where the page puts it', () => {
    const { layer } = popupFor('three-dots-1', 340, 320);
    const controller = rightClick('a[href="/messages/t/661/"] span', 200, 150);
    expect(layer.hasAttribute('data-mui-at-cursor')).toBe(true);

    layer.setAttribute('hidden', '');
    vi.advanceTimersByTime(100);
    expect(layer.hasAttribute('data-mui-at-cursor')).toBe(false);
    expect(layer.style.getPropertyValue('--mui-cursor-dx')).toBe('');
    controller.destroy();
  });

  it('leaves a popup opened with its own button where the page put it', () => {
    const { layer } = popupFor('three-dots-1', 340, 320);
    const controller = createContextMenuController(document, () => ({ ...DEFAULT_SETTINGS }));
    controller.start();
    document.querySelector<HTMLElement>('[data-testid="three-dots-1"]')!.click();
    vi.advanceTimersByTime(100);
    expect(layer.hasAttribute('data-mui-at-cursor')).toBe(false);
    controller.destroy();
  });
});
