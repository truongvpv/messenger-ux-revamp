// SPDX-FileCopyrightText: 2026 Judas Desloria
// SPDX-License-Identifier: MIT

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { createLeftSidebarController } from '../../src/polish/leftSidebarController';
import { POLISH_STYLES } from '../../src/polish/polishStyles';

const LEFT_SIDEBAR_VI_HTML = `
<div id="mount_0_0_fb">
  <div role="banner">Nav</div>
  <div class="messages-shell">
    <div class="left-outer-col" style="width: 360px;">
      <div role="navigation" aria-label="Đoạn chat">
        <div class="left-header">
          <h1>Đoạn chat</h1>
          <div class="left-header-actions">
            <div role="button" aria-label="Tùy chọn">...</div>
            <a role="link" aria-label="Tin nhắn mới" href="/messages/new/">✎</a>
          </div>
        </div>
        <div class="search-outer">
          <label class="search-pill">
            <svg width="16" height="16"></svg>
            <input type="search" aria-label="Tìm kiếm trên Messenger" placeholder="Tìm kiếm trên Messenger" />
          </label>
        </div>
        <div class="filter-tabs" role="tablist">
          <button role="tab">Tất cả</button>
          <button role="tab">Chưa đọc</button>
          <button role="tab">Nhóm</button>
        </div>
        <div role="grid" aria-label="Đoạn chat">
          <div role="row">
            <div class="row-card">
              <a href="/messages/t/101/" aria-current="page">
                <div class="row-flex">
                  <div class="avatar-col">
                    <img src="https://example.com/a.jpg" width="56" height="56" />
                    <span class="online-dot"></span>
                  </div>
                  <div class="text-col">
                    <span>Sunday Detox</span>
                    <span>Hiếu: Nay lại trốn r · 3 phút</span>
                  </div>
                  <div class="trailing-col">
                    <span aria-label="Đã tắt thông báo">🔕</span>
                  </div>
                </div>
              </a>
              <div role="button" aria-label="Menu">...</div>
            </div>
          </div>
        </div>
      </div>
    </div>
    <div role="main">Main chat</div>
  </div>
</div>
`;

describe('polish/leftSidebarController', () => {
  beforeEach(() => {
    document.body.innerHTML = LEFT_SIDEBAR_VI_HTML;
    document.documentElement.removeAttribute('data-mui-left-collapsed');
  });

  it('tags left column wrappers up to main sibling and toggles collapse on clicking "Đoạn chat"', () => {
    const onToggle = vi.fn();
    let collapsed = false;

    const ctrl = createLeftSidebarController(document, {
      isCollapsed: () => collapsed,
      onToggleCollapse: (next) => {
        collapsed = next;
        onToggle(next);
      },
    });
    ctrl.start();

    // Left outer column and navigation tagged, but [role="main"] is NOT tagged
    expect(document.querySelector('.left-outer-col')?.getAttribute('data-mui-left-column')).toBe(
      'true',
    );
    expect(
      document.querySelector('[role="navigation"]')?.getAttribute('data-mui-left-column'),
    ).toBe('true');
    expect(
      document.querySelector('[role="main"]')?.getAttribute('data-mui-left-column'),
    ).toBeNull();

    // Heading tagged
    const heading = document.querySelector<HTMLElement>('h1')!;
    expect(heading.getAttribute('data-mui-chats-heading')).toBe('true');

    // Filter tabs above grid fade in-place (preserving vertical Y position of chat list!),
    // while horizontal text/trailing blocks hide completely so they don't overflow the rail
    expect(
      document.querySelector('.filter-tabs')?.getAttribute('data-mui-left-fade-collapsed'),
    ).toBe('true');
    expect(document.querySelector('.text-col')?.getAttribute('data-mui-left-hide-collapsed')).toBe(
      'true',
    );
    expect(
      document.querySelector('.avatar-col')?.getAttribute('data-mui-left-hide-collapsed'),
    ).toBeNull();
    expect(document.querySelector('.search-pill')?.getAttribute('data-mui-left-search-wrap')).toBe(
      'true',
    );

    // Clicking "Đoạn chat" collapses
    heading.click();
    expect(onToggle).toHaveBeenLastCalledWith(true);
    expect(document.documentElement.getAttribute('data-mui-left-collapsed')).toBe('true');

    // Clicking again expands
    heading.click();
    expect(onToggle).toHaveBeenLastCalledWith(false);
    expect(document.documentElement.getAttribute('data-mui-left-collapsed')).toBe('false');

    ctrl.destroy();
  });

  it('expands sidebar and focuses search input when clicking search pill while collapsed', () => {
    let collapsed = true;
    const onToggle = vi.fn((next: boolean) => {
      collapsed = next;
    });

    const ctrl = createLeftSidebarController(document, {
      isCollapsed: () => collapsed,
      onToggleCollapse: onToggle,
    });
    ctrl.start();

    expect(document.documentElement.getAttribute('data-mui-left-collapsed')).toBe('true');

    const searchWrap = document.querySelector<HTMLElement>('[data-mui-left-search-wrap="true"]')!;
    const searchInput = document.querySelector<HTMLInputElement>('input[type="search"]')!;
    const focusSpy = vi.spyOn(searchInput, 'focus');

    searchWrap.click();

    expect(onToggle).toHaveBeenCalledWith(false);
    expect(document.documentElement.getAttribute('data-mui-left-collapsed')).toBe('false');
    expect(focusSpy).toHaveBeenCalled();

    ctrl.destroy();
  });

  it('also recognizes English "Chats" heading', () => {
    document.querySelector('h1')!.textContent = 'Chats';
    const onToggle = vi.fn();
    const ctrl = createLeftSidebarController(document, {
      isCollapsed: () => false,
      onToggleCollapse: onToggle,
    });
    ctrl.start();

    const heading = document.querySelector<HTMLElement>('h1')!;
    expect(heading.getAttribute('data-mui-chats-heading')).toBe('true');
    heading.click();
    expect(onToggle).toHaveBeenCalledWith(true);

    ctrl.destroy();
  });

  it('strictly hides ALL non-whitelisted components (div-based filter bar, banners, text under SVG-masked avatars)', () => {
    document.body.innerHTML = `
      <div id="mount_0_0_fb">
        <div class="shell">
          <div class="left-col">
            <div role="navigation" aria-label="Đoạn chat">
              <div class="header-wrap">
                <h1>Đoạn chat</h1>
                <div class="header-btns"><button>...</button><a href="/messages/new/">✎</a></div>
              </div>
              <div class="search-section">
                <label><svg width="16" height="16"></svg><input type="search" placeholder="Tìm kiếm trên Messenger" /></label>
              </div>
              <div class="random-fb-filter-bar">
                <div><span>Tất cả</span></div>
                <div><span>Chưa đọc</span></div>
                <div><span>Nhóm</span></div>
              </div>
              <div class="random-fb-promo-banner">Bật thông báo trên máy tính</div>
              <div role="grid">
                <div role="row">
                  <div class="row-inner">
                    <a href="/messages/t/999/">
                      <div class="row-flex-svg">
                        <div class="svg-avatar-box">
                          <svg role="none" style="height: 56px; width: 56px;">
                            <mask id="m1"><circle cx="28" cy="28" r="28"></circle></mask>
                            <g mask="url(#m1)"><image href="https://example.com/apple.jpg" width="56" height="56"></image></g>
                          </svg>
                          <span class="green-dot"></span>
                        </div>
                        <div class="nested-text-wrapper">
                          <div class="name-line"><span>Sunday Detox</span></div>
                          <div class="snippet-line"><span>Hiếu: Nay lại trốn r · 3 phút</span></div>
                        </div>
                        <div class="mute-icon-box"><svg width="16" height="16"></svg></div>
                      </div>
                    </a>
                    <div class="hover-dots-wrap"><button aria-label="Menu">...</button></div>
                  </div>
                </div>
              </div>
            </div>
          </div>
          <div role="main">Main</div>
        </div>
      </div>
    `;

    const ctrl = createLeftSidebarController(document, {
      isCollapsed: () => true,
      onToggleCollapse: vi.fn(),
    });
    ctrl.start();

    // Non-whitelisted horizontal header buttons hide; vertical sections above grid fade in-place (keeping Y positions locked!)
    expect(
      document.querySelector('.header-btns')?.getAttribute('data-mui-left-hide-collapsed'),
    ).toBe('true');
    expect(
      document.querySelector('.random-fb-filter-bar')?.getAttribute('data-mui-left-fade-collapsed'),
    ).toBe('true');
    expect(
      document
        .querySelector('.random-fb-promo-banner')
        ?.getAttribute('data-mui-left-fade-collapsed'),
    ).toBe('true');

    // Inside SVG-avatar row: avatar stays visible, text + mute + hover dots MUST be hidden!
    expect(
      document.querySelector('.svg-avatar-box')?.getAttribute('data-mui-left-hide-collapsed'),
    ).toBeNull();
    expect(
      document.querySelector('.nested-text-wrapper')?.getAttribute('data-mui-left-hide-collapsed'),
    ).toBe('true');
    expect(
      document.querySelector('.mute-icon-box')?.getAttribute('data-mui-left-hide-collapsed'),
    ).toBe('true');
    expect(
      document.querySelector('.hover-dots-wrap')?.getAttribute('data-mui-left-hide-collapsed'),
    ).toBe('true');

    // Search wrap & heading MUST stay visible (NOT hidden)
    expect(
      document
        .querySelector('[data-mui-left-search-wrap="true"]')
        ?.getAttribute('data-mui-left-hide-collapsed'),
    ).toBeNull();
    expect(document.querySelector('h1')?.getAttribute('data-mui-left-hide-collapsed')).toBeNull();

    ctrl.destroy();
  });

  it('picks the 56px main avatar instead of a 16px SVG "Seen" mini-avatar', () => {
    document.body.innerHTML = `
      <div id="mount_0_0_fb">
        <div class="shell">
          <div class="left-col">
            <div role="navigation" aria-label="Đoạn chat">
              <h1>Đoạn chat</h1>
              <div role="grid">
                <div role="row">
                  <a href="/messages/t/cat/">
                    <div class="row-flex">
                      <div class="main-avatar-box">
                        <img src="https://example.com/cat-big.jpg" width="56" height="56" />
                      </div>
                      <div class="text-col">
                        <span>Cat Chat</span>
                        <span>Bạn: tắc · 1 giờ</span>
                      </div>
                      <div class="seen-mini-box">
                        <svg width="16" height="16"><image href="https://example.com/cat-small.jpg" width="100%" height="100%" style="width: 100%; height: 100%;" /></svg>
                      </div>
                    </div>
                  </a>
                </div>
              </div>
            </div>
          </div>
          <div role="main">Main</div>
        </div>
      </div>
    `;

    const ctrl = createLeftSidebarController(document, {
      isCollapsed: () => true,
      onToggleCollapse: vi.fn(),
    });
    ctrl.start();

    expect(document.querySelector('.main-avatar-box')?.getAttribute('data-mui-avatar-box')).toBe(
      'true',
    );
    expect(
      document.querySelector('.main-avatar-box')?.getAttribute('data-mui-left-hide-collapsed'),
    ).toBeNull();
    expect(
      document.querySelector('.seen-mini-box')?.getAttribute('data-mui-left-hide-collapsed'),
    ).toBe('true');
    expect(document.querySelector('.text-col')?.getAttribute('data-mui-left-hide-collapsed')).toBe(
      'true',
    );

    ctrl.destroy();
  });

  it('NEVER collapses #mount_0_0_fb or hides main-chat slot when [role="main"] or [role="grid"] has not mounted yet', () => {
    // Simulate Facebook cold load while leftSidebarCollapsed is true:
    // [role="navigation"] mounts first, BEFORE [role="main"] and BEFORE [role="grid"]!
    document.body.innerHTML = `
      <div id="mount_0_0_fb">
        <div role="banner">Top Nav</div>
        <div class="messages-shell">
          <div class="left-outer-col">
            <div role="navigation" aria-label="Đoạn chat">
              <h1>Đoạn chat</h1>
              <label><input type="search" placeholder="Tìm kiếm trên Messenger" /></label>
              <div class="grid-placeholder">Loading chats...</div>
            </div>
          </div>
          <div class="main-placeholder">Loading conversation...</div>
        </div>
      </div>
    `;

    const ctrl = createLeftSidebarController(document, {
      isCollapsed: () => true,
      onToggleCollapse: vi.fn(),
    });
    ctrl.start();

    // CRITICAL: Must NEVER tag #mount_0_0_fb or .messages-shell as left column!
    expect(
      document.getElementById('mount_0_0_fb')?.getAttribute('data-mui-left-column'),
    ).toBeNull();
    expect(
      document.querySelector('.messages-shell')?.getAttribute('data-mui-left-column'),
    ).toBeNull();
    // Must NEVER hide the main chat placeholder or the grid placeholder!
    expect(
      document.querySelector('.main-placeholder')?.getAttribute('data-mui-left-hide-collapsed'),
    ).toBeNull();
    expect(
      document.querySelector('.main-placeholder')?.getAttribute('data-mui-left-fade-collapsed'),
    ).toBeNull();
    expect(
      document.querySelector('.grid-placeholder')?.getAttribute('data-mui-left-hide-collapsed'),
    ).toBeNull();
    // Defers collapsed root attribute until layout is ready
    expect(document.documentElement.getAttribute('data-mui-left-collapsed')).toBe('false');

    // Now Facebook finishes mounting [role="main"] and [role="grid"]
    document.querySelector('.grid-placeholder')!.outerHTML =
      '<div role="grid"><div role="row"><a href="/messages/t/1/"><img width="56" height="56" /><span>Alice</span></a></div></div>';
    document.querySelector('.main-placeholder')!.outerHTML = '<div role="main">Ready chat</div>';

    ctrl.sync();

    expect(document.documentElement.getAttribute('data-mui-left-collapsed')).toBe('true');
    expect(
      document.getElementById('mount_0_0_fb')?.getAttribute('data-mui-left-column'),
    ).toBeNull();
    expect(document.querySelector('.left-outer-col')?.getAttribute('data-mui-left-column')).toBe(
      'true',
    );
    expect(
      document.querySelector('[role="main"]')?.getAttribute('data-mui-left-hide-collapsed'),
    ).toBeNull();

    ctrl.destroy();
  });

  it('matches floating card top/bottom gaps and corner radius from sibling main/right sidebar card', () => {
    document.body.innerHTML = `
      <div id="mount_0_0_fb">
        <div role="banner" id="banner">Top Nav</div>
        <div class="messages-shell">
          <div class="left-outer-col">
            <div role="navigation" id="nav" aria-label="Đoạn chat">
              <h1>Đoạn chat</h1>
              <div role="grid"><div role="row"><a href="/messages/t/1/"><img width="56" height="56" /><span>Alice</span></a></div></div>
            </div>
          </div>
          <div role="main" id="main">
            <div id="main-card" style="border-radius: 14px;">Main chat card</div>
          </div>
        </div>
      </div>
    `;

    const setRect = (el: Element, rect: Partial<DOMRect>) => {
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
    };

    Object.defineProperty(document.documentElement, 'clientHeight', {
      value: 900,
      configurable: true,
    });
    setRect(document.getElementById('banner')!, { left: 0, top: 0, width: 1440, height: 56 });
    setRect(document.getElementById('main')!, { left: 372, top: 56, width: 700, height: 844 });
    setRect(document.getElementById('main-card')!, { left: 372, top: 72, width: 700, height: 812 });
    setRect(document.getElementById('nav')!, { left: 12, top: 72, width: 348, height: 812 });

    const ctrl = createLeftSidebarController(document, {
      isCollapsed: () => false,
      onToggleCollapse: vi.fn(),
    });
    ctrl.start();

    const nav = document.getElementById('nav')!;
    expect(nav.getAttribute('data-mui-left-surface')).toBe('true');
    expect(nav.style.getPropertyValue('--mui-ls-card-top-gap')).toBe('16px');
    expect(nav.style.getPropertyValue('--mui-ls-card-bottom-gap')).toBe('16px');
    expect(nav.style.getPropertyValue('--mui-ls-card-radius')).toBe('14px');
    expect(nav.style.getPropertyValue('--mui-ls-radius')).toBe('14px');
    // Must NEVER override expanded left sidebar width with calc(100% - ...) of the flex container
    expect(POLISH_STYLES).not.toContain('width: calc(100% - var(--mui-ls-card-left-gap');

    ctrl.destroy();
  });

  it('shows text during expand inside a width-locked clipped frame and transitions fixed bg with clip-path (no jump)', () => {
    vi.useFakeTimers();
    try {
      let collapsed = true;
      const ctrl = createLeftSidebarController(document, {
        isCollapsed: () => collapsed,
        onToggleCollapse: (next) => {
          collapsed = next;
        },
      });
      ctrl.start();

      expect(document.documentElement.getAttribute('data-mui-left-collapsed')).toBe('true');
      expect(document.documentElement.getAttribute('data-mui-left-anim')).toBe('idle');

      // Click heading to expand
      const heading = document.querySelector<HTMLElement>('h1')!;
      heading.click();

      // Immediately enters expanding phase with collapsed="false" so text renders inside locked expanded width
      expect(document.documentElement.getAttribute('data-mui-left-collapsed')).toBe('false');
      expect(document.documentElement.getAttribute('data-mui-left-anim')).toBe('expanding');

      // CSS must lock inner content width during expanding/collapsing (clipping text cleanly without reflow)
      // and must NOT hide text with display:none during expanding
      expect(POLISH_STYLES).not.toContain(
        'html[data-mui-plus="on"][data-mui-left-anim="expanding"] [data-mui-left-hide-collapsed="true"] {\n  display: none',
      );
      expect(POLISH_STYLES).toContain(
        'html[data-mui-plus="on"][data-mui-left-anim="expanding"] [data-mui-left-surface="true"] > :not([data-mui-left-header-row])',
      );
      // A header is held that wide by its margin, so that its height does not change
      expect(POLISH_STYLES).toContain(
        'html[data-mui-plus="on"][data-mui-left-anim="expanding"] [data-mui-left-surface="true"] > [data-mui-left-header-row]',
      );
      // Left fixed wallpaper must use clip-path (constant width) so background NEVER jumps or re-centers on expand
      expect(POLISH_STYLES).toContain('clip-path: inset(0');

      // Still expanding mid-transition
      vi.advanceTimersByTime(300);
      expect(document.documentElement.getAttribute('data-mui-left-anim')).toBe('expanding');

      // Finishes cleanly back to idle (zero layout jump)
      vi.advanceTimersByTime(200);
      expect(document.documentElement.getAttribute('data-mui-left-anim')).toBe('idle');

      ctrl.destroy();
      expect(document.documentElement.getAttribute('data-mui-left-anim')).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('skips every expand and collapse phase and lands on the final layout at once when animations are off', () => {
    vi.useFakeTimers();
    try {
      let collapsed = true;
      const root = document.documentElement;
      const ctrl = createLeftSidebarController(document, {
        isCollapsed: () => collapsed,
        isAnimated: () => false,
        onToggleCollapse: (next) => {
          collapsed = next;
        },
      });
      ctrl.start();
      const timersAtRest = vi.getTimerCount();

      const phases: string[] = [];
      const spy = vi.spyOn(root, 'setAttribute');
      spy.mockImplementation(function (this: Element, name: string, value: string) {
        if (name === 'data-mui-left-anim') phases.push(value);
        return Element.prototype.setAttribute.call(this, name, value);
      });

      const heading = document.querySelector<HTMLElement>('h1')!;

      // Expand: final state straight away, no phase other than idle, no animation timer scheduled
      heading.click();
      expect(root.getAttribute('data-mui-left-collapsed')).toBe('false');
      expect(root.getAttribute('data-mui-left-anim')).toBe('idle');
      expect(vi.getTimerCount()).toBe(timersAtRest);

      // Collapse: same
      heading.click();
      expect(root.getAttribute('data-mui-left-collapsed')).toBe('true');
      expect(root.getAttribute('data-mui-left-anim')).toBe('idle');
      expect(vi.getTimerCount()).toBe(timersAtRest);

      expect(phases.length).toBeGreaterThan(0);
      expect(phases.every((phase) => phase === 'idle')).toBe(true);

      spy.mockRestore();
      ctrl.destroy();
    } finally {
      vi.useRealTimers();
    }
  });

  it('captures exact expanded header height, search height, row height, and avatar center X to prevent post-animation jumps', () => {
    const setRect = (el: Element, rect: Partial<DOMRect>) => {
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
    };

    const nav = document.querySelector<HTMLElement>('[role="navigation"]')!;
    const header = document.querySelector<HTMLElement>('.left-header')!;
    const searchPill = document.querySelector<HTMLElement>('.search-pill')!;
    const searchInput = document.querySelector<HTMLElement>('input[type="search"]')!;
    const filterTabs = document.querySelector<HTMLElement>('.filter-tabs')!;
    const grid = document.querySelector<HTMLElement>('[role="grid"]')!;
    const row = document.querySelector<HTMLElement>('[role="row"]')!;
    const avatarCol = document.querySelector<HTMLElement>('.avatar-col')!;

    setRect(nav, { left: 12, top: 72, width: 348, height: 800 });
    setRect(header, { left: 28, top: 84, width: 316, height: 38 });
    setRect(searchPill, { left: 28, top: 132, width: 316, height: 36 });
    setRect(searchInput, { left: 66, top: 132, width: 266, height: 36 }); // inputLeft = 66 - 28 = 38px
    setRect(filterTabs, { left: 28, top: 176, width: 316, height: 44 });
    setRect(grid, { left: 12, top: 220, width: 348, height: 650 });
    setRect(row, { left: 18, top: 220, width: 336, height: 72 });
    setRect(avatarCol, { left: 30, top: 228, width: 56, height: 56 }); // relCenterX = (30 - 12) + 28 = 46

    let collapsed = false;
    const ctrl = createLeftSidebarController(document, {
      isCollapsed: () => collapsed,
      onToggleCollapse: (next) => {
        collapsed = next;
      },
    });
    ctrl.start();

    expect(document.documentElement.style.getPropertyValue('--mui-ls-expanded-width')).toBe(
      '348px',
    );
    expect(nav.style.getPropertyValue('--mui-ls-header-h')).toBe('38px');
    expect(nav.style.getPropertyValue('--mui-ls-search-h')).toBe('36px');
    expect(nav.style.getPropertyValue('--mui-ls-search-w')).toBe('316px');
    expect(nav.style.getPropertyValue('--mui-ls-search-input-left')).toBe('38px');
    expect(filterTabs.style.getPropertyValue('--mui-ls-fade-h')).toBe('44px');
    expect(nav.style.getPropertyValue('--mui-ls-row-h')).toBe('72px');
    expect(nav.style.getPropertyValue('--mui-ls-card-h')).toBe('72px');
    expect(nav.style.getPropertyValue('--mui-ls-center-x')).toBe('46px');

    // Simulate Facebook shrinking the area above [role="grid"] by 11px when collapsed ->
    // verify --mui-ls-grid-y-offset automatically compensates exact 11px!
    vi.useFakeTimers();
    try {
      document.querySelector<HTMLElement>('h1')!.click();
      setRect(grid, { left: 12, top: 209, width: 92, height: 661 });
      vi.advanceTimersByTime(500);
      expect(nav.style.getPropertyValue('--mui-ls-grid-y-offset')).toBe('11px');
      // Repeated syncs must remain idempotent (never double-add 11px -> 22px!)
      ctrl.sync();
      expect(nav.style.getPropertyValue('--mui-ls-grid-y-offset')).toBe('11px');
    } finally {
      vi.useRealTimers();
    }

    // Search SVG must be centered at 50%/50% inside collapsed circle
    expect(POLISH_STYLES).toContain('[data-mui-left-search-wrap="true"] svg');
    expect(POLISH_STYLES).toContain('transform: translate(-50%, -50%) !important;');

    // Heading hover morphs in-place into vector sidebar collapse icon (rounded square + inner left bar)
    // and stays locked as the icon immediately during pre-collapse / collapsing (even after mouseout!)
    expect(POLISH_STYLES).toContain('[data-mui-chats-heading="true"]:hover::before');
    expect(POLISH_STYLES).toContain(
      'html[data-mui-plus="on"][data-mui-left-anim="collapsing"] [data-mui-chats-heading="true"]::before',
    );
    expect(POLISH_STYLES).toContain('data:image/svg+xml');
    expect(POLISH_STYLES).toContain("rect x='3.5' y='3.5'");
    expect(POLISH_STYLES).toContain("line x1='8.75' y1='7.75'");
    // Hidden collapsed components MUST use opacity: 0 (never display: none) to preserve exact original layout
    expect(POLISH_STYLES).not.toContain(
      '[data-mui-left-hide-collapsed="true"]:not([data-mui-temp-reveal="true"]) {\n  display: none',
    );
    expect(POLISH_STYLES).not.toContain('[data-mui-left-header-row="true"] {\n  padding-left: 0');
    expect(POLISH_STYLES).not.toContain('[data-mui-left-search-row="true"] {\n  padding-left: 0');

    ctrl.destroy();
  });

  it('constrains Messenger search results portal strictly inside left sidebar bounds, locks outer page scroll, and keeps card intact even if [role="grid"] unmounts', () => {
    const setRect = (el: Element, rect: Partial<DOMRect>) => {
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
    };

    document.body.innerHTML = `
      <div id="mount_0_0_fb" style="overflow: hidden;">
        <div id="banner" role="banner">
          <div role="listbox" id="fb-global-search-lb">Global search</div>
        </div>
        <div id="workspace-below-banner" style="overflow: hidden;">
          <div id="col-wrap">
            <div id="nav" role="navigation" aria-label="Đoạn chat">
              <div class="left-header"><h1>Đoạn chat</h1></div>
              <div class="search-row">
                <label class="search-pill">
                  <svg></svg>
                  <input type="search" aria-label="Tìm kiếm trên Messenger" aria-expanded="true" aria-controls="msgr-search-lb" />
                </label>
              </div>
              <div role="grid"><div role="row"><a href="/messages/t/1/"><img width="56" height="56" /><span>Alice</span></a></div></div>
            </div>
          </div>
          <div id="main" role="main">
            <div id="main-card" style="border-radius: 12px;">Chat</div>
          </div>
        </div>
        <div class="__fb-dark-mode">
          <div id="search-portal-shell" style="position: absolute; background-color: rgb(36, 37, 38);">
            <div id="search-inner-wrap">
              <ul id="msgr-search-lb" role="listbox">
                <li>Nội dung tìm kiếm mới đây</li>
                <li role="option">Bùi Công Vinh</li>
              </ul>
            </div>
          </div>
        </div>
      </div>
    `;

    Object.defineProperty(document.documentElement, 'clientHeight', {
      value: 900,
      configurable: true,
    });
    const mount = document.getElementById('mount_0_0_fb')!;
    const banner = document.getElementById('banner')!;
    const workspace = document.getElementById('workspace-below-banner')!;
    const nav = document.getElementById('nav')!;
    const main = document.getElementById('main')!;
    const mainCard = document.getElementById('main-card')!;
    const searchPill = document.querySelector<HTMLElement>('.search-pill')!;
    const portalShell = document.getElementById('search-portal-shell')!;
    const innerWrap = document.getElementById('search-inner-wrap')!;
    const lb = document.getElementById('msgr-search-lb')!;
    const globalLb = document.getElementById('fb-global-search-lb')!;

    setRect(mount, { left: 0, top: 0, width: 1440, height: 900 });
    setRect(banner, { left: 0, top: 0, width: 1440, height: 56 });
    setRect(workspace, { left: 0, top: 56, width: 1440, height: 844 });
    setRect(nav, { left: 12, top: 72, width: 348, height: 812 }); // bottom = 884 (16px bottom gap)
    setRect(main, { left: 372, top: 56, width: 700, height: 844 });
    setRect(mainCard, { left: 372, top: 72, width: 700, height: 812 });
    setRect(searchPill, { left: 28, top: 132, width: 316, height: 36 });
    // Search portal starts at y=184 and originally overflows past 900px viewport!
    setRect(portalShell, { left: 12, top: 184, width: 348, height: 880 });
    setRect(lb, { left: 12, top: 184, width: 348, height: 880 });
    setRect(globalLb, { left: 12, top: 48, width: 320, height: 400 });

    // Simulate unwanted page scroll before sync
    workspace.scrollTop = 24;

    const ctrl = createLeftSidebarController(document, {
      isCollapsed: () => false,
      onToggleCollapse: vi.fn(),
    });
    ctrl.start();

    // Outer workspace containers are scroll-locked and snapped back to top
    expect(mount.getAttribute('data-mui-workspace-lock')).toBe('full');
    expect(workspace.getAttribute('data-mui-workspace-lock')).toBe('below-banner');
    expect(workspace.scrollTop).toBe(0);

    // Search results portal is constrained strictly to navBottom - panelTop (884 - 184 = 700px)
    expect(portalShell.getAttribute('data-mui-search-panel')).toBe('true');
    expect(portalShell.style.getPropertyValue('--mui-search-max-h')).toBe('700px');
    expect(portalShell.style.getPropertyValue('--mui-search-width')).toBe('348px');
    expect(portalShell.style.getPropertyValue('--mui-search-radius')).toBe('12px');
    expect(innerWrap.getAttribute('data-mui-search-inner')).toBe('true');
    expect(nav.getAttribute('data-mui-left-search-open')).toBe('true');
    // Global Facebook top-bar search dropdown is NEVER touched
    expect(globalLb.getAttribute('data-mui-search-panel')).toBeNull();

    // Even if Facebook unmounts [role="grid"] during search, left sidebar surface stays intact!
    nav.querySelector('[role="grid"]')!.remove();
    ctrl.sync();
    expect(nav.getAttribute('data-mui-left-surface')).toBe('true');
    expect(portalShell.getAttribute('data-mui-search-panel')).toBe('true');

    // Closing search cleans up search tags cleanly
    portalShell.remove();
    ctrl.sync();
    expect(nav.getAttribute('data-mui-left-search-open')).toBeNull();
    expect(document.documentElement.getAttribute('data-mui-left-search-open')).toBeNull();

    // CSS includes overflow: clip scroll locks & search panel rounding/theme rules
    expect(POLISH_STYLES).toContain('overflow: clip !important;');
    expect(POLISH_STYLES).toContain('[data-mui-workspace-lock="below-banner"]');
    expect(POLISH_STYLES).toContain('[data-mui-search-panel="true"]');

    ctrl.destroy();
    expect(mount.getAttribute('data-mui-workspace-lock')).toBeNull();
    expect(workspace.getAttribute('data-mui-workspace-lock')).toBeNull();
  });

  it('leaves the boxes Facebook lets the workspace spill out of alone, so the bottom of the chat is not cut off', () => {
    // Facebook's own layout with the top bar shown: the outer boxes are 100vh - 56 tall at the very top
    // of the page (overflow: visible) and the workspace inside them starts 56px down, so it runs
    // 56px past their bottom edge. Clipping those boxes hides the composer.
    document.body.innerHTML = `
      <div id="mount_0_0_fb">
        <div id="outer-a"><div id="outer-b">
          <div id="banner" role="banner">Nav</div>
          <div id="shell" style="overflow: hidden;">
            <div id="col"><div id="nav" role="navigation" aria-label="Đoạn chat">
              <div class="left-header"><h1>Đoạn chat</h1></div>
              <div role="grid"><div role="row"><a href="/messages/t/1/"><img width="56" height="56" /><span>Alice</span></a></div></div>
            </div></div>
            <div id="main" role="main"><div id="composer">Message</div></div>
          </div>
        </div></div>
      </div>
    `;
    Object.defineProperty(document.documentElement, 'clientHeight', {
      value: 802,
      configurable: true,
    });
    const rect = (el: Element, top: number, height: number): void => {
      (el as HTMLElement).getBoundingClientRect = () =>
        ({
          x: 0,
          y: top,
          left: 0,
          top,
          width: 1000,
          height,
          right: 1000,
          bottom: top + height,
          toJSON: () => ({}),
        }) as DOMRect;
    };
    const el = (id: string): HTMLElement => document.getElementById(id)!;
    rect(el('mount_0_0_fb'), 0, 746);
    rect(el('outer-a'), 0, 746);
    rect(el('outer-b'), 0, 746);
    rect(el('banner'), 0, 56);
    rect(el('shell'), 56, 746); // 56 + 746 = 802, past the 746 of the boxes around it
    rect(el('nav'), 72, 714);
    rect(el('main'), 56, 746);

    const ctrl = createLeftSidebarController(document, {
      isCollapsed: () => false,
      onToggleCollapse: vi.fn(),
    });
    ctrl.start();

    // the boxes that never scroll are not locked, so nothing clips the 56px that spill out of them
    expect(el('mount_0_0_fb').hasAttribute('data-mui-workspace-lock')).toBe(false);
    expect(el('outer-a').hasAttribute('data-mui-workspace-lock')).toBe(false);
    expect(el('outer-b').hasAttribute('data-mui-workspace-lock')).toBe(false);
    // the box that does scroll (Facebook gives it overflow: hidden) is still locked
    expect(el('shell').getAttribute('data-mui-workspace-lock')).toBe('below-banner');
    ctrl.destroy();
  });

  it('locks a box while it scrolls and lifts the lock when it stops (a post dialog was opened and closed)', () => {
    document.body.innerHTML = `
      <div id="mount_0_0_fb">
        <div id="outer">
          <div id="banner" role="banner">Nav</div>
          <div id="col"><div id="nav" role="navigation" aria-label="Đoạn chat">
            <div class="left-header"><h1>Đoạn chat</h1></div>
            <div role="grid"><div role="row"><a href="/messages/t/1/"><img width="56" height="56" /><span>Alice</span></a></div></div>
          </div></div>
          <div id="main" role="main">Chat</div>
        </div>
      </div>
    `;
    Object.defineProperty(document.documentElement, 'clientHeight', {
      value: 802,
      configurable: true,
    });
    const outer = document.getElementById('outer')!;
    const ctrl = createLeftSidebarController(document, {
      isCollapsed: () => false,
      onToggleCollapse: vi.fn(),
    });
    ctrl.start();
    expect(outer.hasAttribute('data-mui-workspace-lock')).toBe(false);

    outer.style.overflow = 'hidden';
    ctrl.sync();
    expect(outer.getAttribute('data-mui-workspace-lock')).toBe('full');

    // Facebook gives the box overflow: visible again (a post dialog it opened was closed): the lock
    // must come off, or it would clip the 56px that spill out of it and cut off the bottom of the chat
    outer.style.overflow = 'visible';
    ctrl.sync();
    expect(outer.hasAttribute('data-mui-workspace-lock')).toBe(false);

    // and it comes back when the box scrolls again
    outer.style.overflow = 'hidden';
    ctrl.sync();
    expect(outer.getAttribute('data-mui-workspace-lock')).toBe('full');
    ctrl.destroy();
  });

  it('automatically exits Messenger search mode (clicks Back button, sends Escape, blurs input) when collapsing the left sidebar', () => {
    window.history.replaceState({}, '', '/messages/t/1/');
    document.body.innerHTML = `
      <div id="mount_0_0_fb" style="overflow: hidden;">
        <div id="workspace">
          <div id="nav" role="navigation" aria-label="Đoạn chat">
            <div class="left-header"><h1>Đoạn chat</h1></div>
            <div class="search-row">
              <div id="search-back-btn" role="button" aria-label="Quay lại">←</div>
              <label class="search-pill">
                <svg></svg>
                <input id="search-inp" type="search" aria-label="Tìm kiếm trên Messenger" aria-expanded="true" aria-controls="msgr-search-lb" />
              </label>
            </div>
            <div role="grid"><div role="row"><a href="/messages/t/1/"><img width="56" height="56" /><span>Alice</span></a></div></div>
          </div>
          <div id="main" role="main">Chat</div>
        </div>
        <div class="__fb-dark-mode">
          <div id="search-portal" style="position: absolute;">
            <ul id="msgr-search-lb" role="listbox"><li role="option">Bùi Công Vinh</li></ul>
          </div>
        </div>
      </div>
    `;

    const backBtn = document.getElementById('search-back-btn')!;
    const searchInput = document.getElementById('search-inp') as HTMLInputElement;
    const portal = document.getElementById('search-portal')!;
    const heading = document.querySelector<HTMLElement>('h1')!;

    const backClickSpy = vi.fn(() => {
      // Simulate Facebook closing search overlay on Back click
      portal.remove();
      backBtn.remove();
      searchInput.setAttribute('aria-expanded', 'false');
    });
    backBtn.addEventListener('click', backClickSpy);

    const escapeSpy = vi.fn();
    searchInput.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') escapeSpy();
    });
    const blurSpy = vi.spyOn(searchInput, 'blur');

    let collapsed = false;
    const ctrl = createLeftSidebarController(document, {
      isCollapsed: () => collapsed,
      onToggleCollapse: (next) => {
        collapsed = next;
      },
    });
    ctrl.start();

    expect(document.getElementById('nav')?.getAttribute('data-mui-left-search-open')).toBe('true');

    // Click "Đoạn chat" to collapse -> immediately exits search AND collapses cleanly!
    heading.click();
    expect(backClickSpy).toHaveBeenCalledTimes(1);
    expect(escapeSpy).toHaveBeenCalledTimes(1);
    expect(blurSpy).toHaveBeenCalled();
    expect(collapsed).toBe(true);
    expect(document.documentElement.getAttribute('data-mui-left-collapsed')).toBe('true');
    expect(document.getElementById('nav')?.getAttribute('data-mui-left-search-open')).toBeNull();
    // Outer workspace scroll lock stays active while collapsed
    expect(document.getElementById('mount_0_0_fb')?.getAttribute('data-mui-workspace-lock')).toBe(
      'full',
    );

    ctrl.destroy();
  });
});
