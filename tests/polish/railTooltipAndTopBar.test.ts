import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  createRailTooltipController,
  extractRailRowPreview,
  RAIL_TOOLTIP_ID,
} from '../../src/polish/railTooltipController';
import { createTopBarController, TOPBAR_HOTZONE_ID } from '../../src/polish/topBarController';
import { createLeftSidebarController } from '../../src/polish/leftSidebarController';
import { POLISH_STYLES } from '../../src/polish/polishStyles';
import type { TopBarMode } from '../../src/shared/settings';

function setRect(el: Element, rect: Partial<DOMRect>) {
  el.getBoundingClientRect = () =>
    ({
      x: rect.left ?? 0,
      y: rect.top ?? 0,
      left: rect.left ?? 0,
      top: rect.top ?? 0,
      width: rect.width ?? 0,
      height: rect.height ?? 0,
      right: (rect.left ?? 0) + (rect.width ?? 0),
      bottom: (rect.top ?? 0) + (rect.height ?? 0),
      toJSON: () => ({}),
    }) as DOMRect;
}

describe('polish/railTooltipController (Collapsed Left Rail Floating Tooltip)', () => {
  beforeEach(() => {
    document.body.innerHTML = `
      <div id="mount_0_0_fb">
        <div role="navigation" data-mui-left-surface="true" aria-label="Đoạn chat">
          <h1 data-mui-chats-heading="true">Đoạn chat</h1>
          <label data-mui-left-search-wrap="true">
            <input type="search" placeholder="Tìm kiếm trên Messenger" />
          </label>
          <div role="grid">
            <div role="row">
              <div class="card-1" data-mui-chat-card="true">
                <a id="row-online" href="/messages/t/101/">
                  <div class="av"><img width="56" height="56" /><span>Đang hoạt động</span></div>
                  <div class="txt">
                    <span style="font-weight: 700;">66B NGUYỄN SĨ SÁCH</span>
                    <span>đcu thằng ốc đảo: tí đọc · 11 phút</span>
                  </div>
                </a>
              </div>
            </div>
            <div role="row">
              <div class="card-2" data-mui-chat-card="true">
                <a id="row-normal" href="/messages/t/102/">
                  <div class="av"><img width="56" height="56" /></div>
                  <div class="txt">
                    <span>Sunday Detox</span>
                    <span>Hiếu đã gửi 1 ảnh · 4 giờ</span>
                  </div>
                </a>
              </div>
            </div>
          </div>
        </div>
      </div>
    `;
    document.documentElement.setAttribute('data-mui-left-collapsed', 'true');
    document.documentElement.setAttribute('data-mui-left-anim', 'idle');

    const nav = document.querySelector('[role="navigation"]')!;
    setRect(nav, { left: 12, top: 72, width: 92, height: 700 });
    setRect(document.querySelector('.card-1')!, { left: 18, top: 220, width: 72, height: 72 });
    setRect(document.querySelector('.card-2')!, { left: 18, top: 292, width: 72, height: 72 });
    setRect(document.querySelector('[data-mui-left-search-wrap="true"]')!, {
      left: 22,
      top: 132,
      width: 36,
      height: 36,
    });
  });

  afterEach(() => {
    document.getElementById(RAIL_TOOLTIP_ID)?.remove();
    document.documentElement.removeAttribute('data-mui-left-collapsed');
    document.documentElement.removeAttribute('data-mui-left-anim');
  });

  it('extracts name, preview snippet, online dot, and unread indicator accurately', () => {
    const onlineAnchor = document.getElementById('row-online') as HTMLAnchorElement;
    const p1 = extractRailRowPreview(onlineAnchor);
    expect(p1.name).toBe('66B NGUYỄN SĨ SÁCH');
    expect(p1.snippet).toBe('đcu thằng ốc đảo: tí đọc · 11 phút');
    expect(p1.isOnline).toBe(true);
    expect(p1.isUnread).toBe(true);

    const normalAnchor = document.getElementById('row-normal') as HTMLAnchorElement;
    const p2 = extractRailRowPreview(normalAnchor);
    expect(p2.name).toBe('Sunday Detox');
    expect(p2.snippet).toBe('Hiếu đã gửi 1 ảnh · 4 giờ');
    expect(p2.isOnline).toBe(false);
    expect(p2.isUnread).toBe(false);
  });

  it('extracts chat names and message snippets that contain inline Facebook emoji <img> tags instead of falling through to the message preview', () => {
    const emojiRow = document.createElement('a');
    emojiRow.href = '/messages/e2ee/t/25010622201918487/';
    emojiRow.innerHTML = `
      <div class="av">
        <img width="56" height="56" alt="avatar" src="https://scontent.example.com/av.jpg" />
        <span>Đang hoạt động</span>
      </div>
      <div class="txt">
        <div class="title">
          <span dir="auto">secret gay boyfriend <span><img height="16" width="16" alt="🏳️‍🌈" src="https://static.xx.fbcdn.net/images/emoji.php/v9/t1/1.png" /></span></span>
        </div>
        <div class="preview">
          <span>Bạn: xem hết là hiểu</span>
          <span> · </span>
          <span>1 phút</span>
        </div>
      </div>
    `;
    document.body.appendChild(emojiRow);

    const pEmoji = extractRailRowPreview(emojiRow);
    expect(pEmoji.name).toBe('secret gay boyfriend 🏳️‍🌈');
    expect(pEmoji.snippet).toBe('Bạn: xem hết là hiểu · 1 phút');
    expect(pEmoji.isOnline).toBe(true);

    const multiSpanRow = document.createElement('a');
    multiSpanRow.href = '/messages/t/555/';
    multiSpanRow.innerHTML = `
      <div class="txt">
        <div>
          <span><span>Sunday Detox </span><span><img height="16" width="16" alt="😍" src="https://static.xx.fbcdn.net/images/emoji.php/v9/t2/1.png" /></span></span>
        </div>
        <div>
          <span>Hiếu: <span><img height="16" width="16" alt="❤️" src="https://static.xx.fbcdn.net/images/emoji.php/v9/t3/1.png" /></span></span>
          <span>13 phút</span>
        </div>
      </div>
    `;
    document.body.appendChild(multiSpanRow);

    const pMulti = extractRailRowPreview(multiSpanRow);
    expect(pMulti.name).toBe('Sunday Detox 😍');
    expect(pMulti.snippet).toBe('Hiếu: ❤️ · 13 phút');
  });

  it('shows floating tooltip outside Facebook React tree ONLY when collapsed & settled, and hides on expand or leave', () => {
    let enabled = true;
    const ctrl = createRailTooltipController(document, { isEnabled: () => enabled });
    ctrl.start();

    const row1 = document.getElementById('row-online')!;
    row1.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));

    const tip = document.getElementById(RAIL_TOOLTIP_ID);
    expect(tip).not.toBeNull();
    // Portal must be mounted outside #mount_0_0_fb so FB React never touches it
    expect(document.getElementById('mount_0_0_fb')?.contains(tip!)).toBe(false);
    expect(tip?.getAttribute('data-visible')).toBe('true');
    expect(tip?.querySelector('.mui-rt-name')?.textContent).toBe('66B NGUYỄN SĨ SÁCH');
    expect(tip?.querySelector('.mui-rt-snippet')?.textContent).toBe(
      'đcu thằng ốc đảo: tí đọc · 11 phút',
    );
    expect((tip?.querySelector('.mui-rt-online') as HTMLElement).hidden).toBe(false);
    expect((tip?.querySelector('.mui-rt-unread') as HTMLElement).hidden).toBe(false);
    expect(tip?.style.left).toBe('114px'); // nav.right (104) + 10
    expect(tip?.style.top).toBe('256px'); // 220 + 72/2

    // Hovering collapsed search pill shows search tooltip
    const searchWrap = document.querySelector('[data-mui-left-search-wrap="true"]')!;
    searchWrap.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
    expect(tip?.querySelector('.mui-rt-name')?.textContent).toBe('Tìm kiếm trên Messenger');
    expect((tip?.querySelector('.mui-rt-snippet') as HTMLElement).hidden).toBe(true);

    // Expanding left sidebar immediately hides tooltip
    document.documentElement.setAttribute('data-mui-left-collapsed', 'false');
    ctrl.sync();
    expect(tip?.getAttribute('data-visible')).toBe('false');

    // Hovering while expanded does NOT show tooltip
    row1.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
    expect(tip?.getAttribute('data-visible')).toBe('false');

    // Turning off setting disables tooltip even when collapsed
    document.documentElement.setAttribute('data-mui-left-collapsed', 'true');
    enabled = false;
    row1.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
    expect(tip?.getAttribute('data-visible')).toBe('false');

    ctrl.destroy();
    expect(document.getElementById(RAIL_TOOLTIP_ID)).toBeNull();
  });
});

describe('polish/topBarController (Focus / Zen Mode — Hide & Auto-Hide Facebook Top Bar)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    document.body.innerHTML = `
      <div id="mount_0_0_fb">
        <div class="banner-shell" style="height: 56px;">
          <div role="banner" id="fb-banner" style="height: 56px;">
            <a href="/">Home</a>
            <input type="search" id="fb-top-search" />
          </div>
        </div>
        <div class="banner-spacer" style="height: 56px;"></div>
        <div class="workspace-outer" style="padding-top: 56px; height: calc(100vh - 56px);">
          <div class="left-col">
            <div role="navigation" id="nav" aria-label="Đoạn chat">
              <h1>Đoạn chat</h1>
              <div role="grid"><div role="row"><a href="/messages/t/1/"><img width="56" height="56" /><span>Alice</span></a></div></div>
            </div>
          </div>
          <div role="main" id="main">Main chat</div>
        </div>
      </div>
    `;
    Object.defineProperty(document.documentElement, 'clientHeight', {
      value: 900,
      configurable: true,
    });
    setRect(document.querySelector('.banner-shell')!, { left: 0, top: 0, width: 1440, height: 56 });
    setRect(document.getElementById('fb-banner')!, { left: 0, top: 0, width: 1440, height: 56 });
    setRect(document.querySelector('.banner-spacer')!, {
      left: 0,
      top: 0,
      width: 1440,
      height: 56,
    });
    setRect(document.querySelector('.workspace-outer')!, {
      left: 0,
      top: 56,
      width: 1440,
      height: 844,
    });
    setRect(document.getElementById('nav')!, { left: 12, top: 16, width: 348, height: 868 });
  });

  afterEach(() => {
    vi.useRealTimers();
    document.getElementById(TOPBAR_HOTZONE_ID)?.remove();
    document.documentElement.removeAttribute('data-mui-topbar');
    document.documentElement.removeAttribute('data-mui-topbar-revealed');
  });

  it('collapses banner shell, spacer, and top offset in hidden mode and restores everything in visible mode', () => {
    let mode: TopBarMode = 'hidden';
    const onLayoutShift = vi.fn();

    const ctrl = createTopBarController(document, {
      getMode: () => mode,
      onLayoutShift,
    });
    ctrl.start();

    expect(document.documentElement.getAttribute('data-mui-topbar')).toBe('hidden');
    expect(document.getElementById('fb-banner')?.getAttribute('data-mui-fb-banner')).toBe('true');
    expect(document.querySelector('.banner-shell')?.getAttribute('data-mui-fb-banner-shell')).toBe(
      'true',
    );
    expect(
      document.querySelector('.banner-spacer')?.getAttribute('data-mui-fb-banner-spacer'),
    ).toBe('true');
    expect(
      document.querySelector('.workspace-outer')?.getAttribute('data-mui-fb-workspace-top'),
    ).toBe('true');
    expect(
      document.querySelector('.workspace-outer')?.getAttribute('data-mui-fb-workspace-fullh'),
    ).toBe('true');
    // Hidden mode should NOT mount hover hotzone
    expect(document.getElementById(TOPBAR_HOTZONE_ID)).toBeNull();

    // Left sidebar metrics should use bannerBottom = 0 when top bar is hidden
    const leftCtrl = createLeftSidebarController(document, {
      isCollapsed: () => false,
      onToggleCollapse: vi.fn(),
    });
    leftCtrl.start();
    expect(document.getElementById('nav')?.style.getPropertyValue('--mui-banner-h')).toBe('0px');
    leftCtrl.destroy();

    // Switch back to visible -> removes all collapse tags cleanly
    mode = 'visible';
    ctrl.sync();
    expect(document.documentElement.getAttribute('data-mui-topbar')).toBe('visible');
    expect(
      document.querySelector('.banner-shell')?.getAttribute('data-mui-fb-banner-shell'),
    ).toBeNull();
    expect(
      document.querySelector('.banner-spacer')?.getAttribute('data-mui-fb-banner-spacer'),
    ).toBeNull();
    expect(
      document.querySelector('.workspace-outer')?.getAttribute('data-mui-fb-workspace-top'),
    ).toBeNull();
    expect(
      document.querySelector('.workspace-outer')?.getAttribute('data-mui-fb-workspace-fullh'),
    ).toBeNull();

    ctrl.destroy();
  });

  it('reveals top bar on hovering top-edge hotzone in auto-hide mode and hides gracefully after leaving', () => {
    const mode: TopBarMode = 'auto-hide';
    const ctrl = createTopBarController(document, { getMode: () => mode });
    ctrl.start();

    expect(document.documentElement.getAttribute('data-mui-topbar')).toBe('auto-hide');
    const hotzone = document.getElementById(TOPBAR_HOTZONE_ID);
    expect(hotzone).not.toBeNull();
    expect(document.documentElement.getAttribute('data-mui-topbar-revealed')).toBeNull();

    // Hover top edge hotzone -> banner glides down once the pointer has rested there for 250ms
    hotzone!.dispatchEvent(new MouseEvent('mouseenter', { bubbles: false }));
    vi.advanceTimersByTime(250);
    expect(document.documentElement.getAttribute('data-mui-topbar-revealed')).toBe('true');

    // Leave banner -> stays visible during 380ms grace, then glides smoothly away
    const banner = document.getElementById('fb-banner')!;
    banner.dispatchEvent(new MouseEvent('mouseleave', { bubbles: false }));
    vi.advanceTimersByTime(300);
    expect(document.documentElement.getAttribute('data-mui-topbar-revealed')).toBe('true');
    vi.advanceTimersByTime(120);
    expect(document.documentElement.getAttribute('data-mui-topbar-revealed')).toBeNull();

    // CSS includes full Focus Mode and Rail Tooltip styling
    expect(POLISH_STYLES).toContain('--header-height: 0px !important;');
    expect(POLISH_STYLES).toContain('#mui-rail-tooltip');

    ctrl.destroy();
    expect(document.getElementById(TOPBAR_HOTZONE_ID)).toBeNull();
    expect(document.documentElement.getAttribute('data-mui-topbar')).toBeNull();
  });

  describe('reveal delay on the top edge', () => {
    const revealed = (): string | null =>
      document.documentElement.getAttribute('data-mui-topbar-revealed');
    const moveTo = (clientY: number, target: Element = document.body): void => {
      target.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientY }));
    };

    it('waits 250ms on the hotzone before showing the bar', () => {
      const ctrl = createTopBarController(document, { getMode: () => 'auto-hide' });
      ctrl.start();

      document
        .getElementById(TOPBAR_HOTZONE_ID)!
        .dispatchEvent(new MouseEvent('mouseenter', { bubbles: false }));
      vi.advanceTimersByTime(249);
      expect(revealed()).toBeNull();
      vi.advanceTimersByTime(1);
      expect(revealed()).toBe('true');
      ctrl.destroy();
    });

    it('waits 250ms when the pointer rests within 6px of the window top', () => {
      const ctrl = createTopBarController(document, { getMode: () => 'auto-hide' });
      ctrl.start();

      moveTo(2);
      vi.advanceTimersByTime(200);
      // Small movements along the edge must not restart the countdown
      moveTo(4);
      vi.advanceTimersByTime(49);
      expect(revealed()).toBeNull();
      vi.advanceTimersByTime(1);
      expect(revealed()).toBe('true');
      ctrl.destroy();
    });

    it('does nothing when the pointer only brushes past the edge', () => {
      const ctrl = createTopBarController(document, { getMode: () => 'auto-hide' });
      ctrl.start();
      const hotzone = document.getElementById(TOPBAR_HOTZONE_ID)!;

      hotzone.dispatchEvent(new MouseEvent('mouseenter', { bubbles: false }));
      vi.advanceTimersByTime(100);
      hotzone.dispatchEvent(new MouseEvent('mouseleave', { bubbles: false }));
      vi.advanceTimersByTime(500);
      expect(revealed()).toBeNull();

      moveTo(3);
      vi.advanceTimersByTime(100);
      moveTo(300);
      vi.advanceTimersByTime(500);
      expect(revealed()).toBeNull();
      ctrl.destroy();
    });

    it('does not cancel the countdown while the pointer is inside the 10px hotzone below 6px', () => {
      const ctrl = createTopBarController(document, { getMode: () => 'auto-hide' });
      ctrl.start();
      const hotzone = document.getElementById(TOPBAR_HOTZONE_ID)!;

      moveTo(2);
      vi.advanceTimersByTime(100);
      moveTo(8, hotzone);
      vi.advanceTimersByTime(150);
      expect(revealed()).toBe('true');
      ctrl.destroy();
    });

    it('shows the bar at once for the banner itself and for keyboard focus', () => {
      const ctrl = createTopBarController(document, { getMode: () => 'auto-hide' });
      ctrl.start();
      const banner = document.getElementById('fb-banner')!;

      banner.dispatchEvent(new MouseEvent('mouseenter', { bubbles: false }));
      expect(revealed()).toBe('true');

      banner.dispatchEvent(new MouseEvent('mouseleave', { bubbles: false }));
      vi.advanceTimersByTime(500);
      expect(revealed()).toBeNull();

      banner.dispatchEvent(new FocusEvent('focusin', { bubbles: false }));
      expect(revealed()).toBe('true');
      ctrl.destroy();
    });

    it('keeps an already showing bar open at once when the pointer returns to the edge', () => {
      const ctrl = createTopBarController(document, { getMode: () => 'auto-hide' });
      ctrl.start();
      const banner = document.getElementById('fb-banner')!;

      banner.dispatchEvent(new MouseEvent('mouseenter', { bubbles: false }));
      banner.dispatchEvent(new MouseEvent('mouseleave', { bubbles: false }));
      vi.advanceTimersByTime(300);
      moveTo(1);
      vi.advanceTimersByTime(300);
      expect(revealed()).toBe('true');
      ctrl.destroy();
    });

    it('drops a pending reveal when the mode changes or the controller is destroyed', () => {
      let mode: TopBarMode = 'auto-hide';
      const ctrl = createTopBarController(document, { getMode: () => mode });
      ctrl.start();

      moveTo(1);
      vi.advanceTimersByTime(100);
      mode = 'visible';
      ctrl.sync();
      vi.advanceTimersByTime(500);
      expect(revealed()).toBeNull();

      mode = 'auto-hide';
      ctrl.sync();
      moveTo(1);
      vi.advanceTimersByTime(100);
      ctrl.destroy();
      vi.advanceTimersByTime(500);
      expect(revealed()).toBeNull();
    });
  });
});
