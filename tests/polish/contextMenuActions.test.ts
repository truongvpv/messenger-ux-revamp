import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createContextMenuController } from '../../src/polish/contextMenuController';
import { createChatRowEnhancer } from '../../src/polish/chatRowEnhancer';
import { findChatRowCards } from '../../src/messenger/domDetector';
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
    document.querySelector('[data-testid="vi-long-react"]')!.addEventListener('click', longReactSpy);

    const siblingReactSpy = vi.fn();
    document.querySelector('[data-testid="sibling-react"]')!.addEventListener('click', siblingReactSpy);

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
      ({ width: 180, height: 140, top: 200, left: 400, right: 580, bottom: 340, x: 400, y: 200, toJSON: () => ({}) }) as DOMRect;
    msgMenu.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') msgMenu.remove();
    });
    document.body.appendChild(msgMenu);

    // 1. Clicking outside on empty main area immediately dismisses the message 3-dots menu + spawns animated exit ghost
    document.querySelector('[role="main"]')!.dispatchEvent(
      new MouseEvent('pointerdown', { bubbles: true, button: 0 }),
    );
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

  it('NEVER treats inline message [role="toolbar"] inside [role="main"] or 0x0 hidden menus as open popovers (prevents Escape teleport-to-bottom on click)', () => {
    const ctrl = createContextMenuController(document, () => ({ ...DEFAULT_SETTINGS }));
    ctrl.start();

    // Simulate real browser layout engine (body has width > 0)
    const origBodyRect = document.body.getBoundingClientRect;
    document.body.getBoundingClientRect = () =>
      ({ width: 1440, height: 900, top: 0, left: 0, right: 1440, bottom: 900, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect;

    try {
      // 1. Inline hover toolbar inside [role="main"] containing a "Bày tỏ cảm xúc" button
      const inlineToolbar = document.createElement('div');
      inlineToolbar.setAttribute('role', 'toolbar');
      inlineToolbar.setAttribute('aria-label', 'Bày tỏ cảm xúc');
      inlineToolbar.innerHTML = '<button aria-label="Bày tỏ cảm xúc">☺</button><button aria-label="Trả lời">↩</button>';
      inlineToolbar.getBoundingClientRect = () =>
        ({ width: 120, height: 36, top: 200, left: 500, right: 620, bottom: 236, x: 500, y: 200, toJSON: () => ({}) }) as DOMRect;
      document.querySelector('[role="main"]')!.appendChild(inlineToolbar);

      // 2. Hidden 0x0 [role="menu"] stub left in DOM by Facebook
      const zeroMenu = document.createElement('div');
      zeroMenu.setAttribute('role', 'menu');
      zeroMenu.getBoundingClientRect = () =>
        ({ width: 0, height: 0, top: 0, left: 0, right: 0, bottom: 0, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect;
      document.body.appendChild(zeroMenu);

      const globalEscapeSpy = vi.fn();
      window.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') globalEscapeSpy();
      });
      document.body.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') globalEscapeSpy();
      });

      // Clicking inside the chat pane MUST NOT fire any synthetic Escape!
      document.querySelector('[role="main"]')!.dispatchEvent(
        new MouseEvent('pointerdown', { bubbles: true, button: 0 }),
      );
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
      ({ width: 240, height: 48, top: 300, left: 420, right: 660, bottom: 348, x: 420, y: 300, toJSON: () => ({}) }) as DOMRect;
    const innerToolbar = emoteDialog.querySelector<HTMLElement>('[role="toolbar"]')!;
    innerToolbar.getBoundingClientRect = () =>
      ({ width: 236, height: 44, top: 302, left: 422, right: 658, bottom: 346, x: 422, y: 302, toJSON: () => ({}) }) as DOMRect;

    emoteDialog.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') emoteDialog.remove();
    });
    darkThemeHost.appendChild(emoteDialog);
    document.body.appendChild(darkThemeHost);

    // Dismiss by clicking outside
    document.querySelector('[role="main"]')!.dispatchEvent(
      new MouseEvent('pointerdown', { bubbles: true, button: 0 }),
    );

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
        ({ width: 220, height: 46, top: 200, left: 380, right: 600, bottom: 246, x: 380, y: 200, toJSON: () => ({}) }) as DOMRect;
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
});
