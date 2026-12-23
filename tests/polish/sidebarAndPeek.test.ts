// SPDX-FileCopyrightText: 2026 Judas Desloria
// SPDX-License-Identifier: MIT

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createSidebarController } from '../../src/polish/sidebarController';
import { DEFAULT_SETTINGS } from '../../src/shared/settings';

function createFacebookDom() {
  document.body.innerHTML = `
    <div id="mount_0_0_fb">
      <div role="banner" style="height: 56px;">Nav</div>
      <div class="shell">
        <div role="navigation" aria-label="Đoạn chat">
          <a href="/messages/t/555/" aria-current="page"><span>Phạm Hiếu</span></a>
        </div>
        <div role="main">
          <div class="chat-col">
            <div class="header">
              <h2>Phạm Hiếu</h2>
              <div role="button" aria-label="Thông tin về cuộc trò chuyện" aria-pressed="false">i</div>
            </div>
            <div role="grid"><div role="row">Hello</div></div>
          </div>
        </div>
      </div>
    </div>
  `;

  const main = document.querySelector('[role="main"]')!;
  const infoBtn = document.querySelector<HTMLElement>(
    '[aria-label="Thông tin về cuộc trò chuyện"]',
  )!;
  let sidebarEl: HTMLElement | null = null;

  const mountSidebar = (
    html = '<div>Thông tin về đoạn chat</div><div>Tùy chỉnh đoạn chat</div>',
  ) => {
    if (sidebarEl && sidebarEl.isConnected) sidebarEl.remove();
    sidebarEl = document.createElement('div');
    sidebarEl.innerHTML = html;
    sidebarEl.getBoundingClientRect = () =>
      ({
        width: 344,
        height: 700,
        top: 56,
        left: 900,
        right: 1244,
        bottom: 756,
        x: 900,
        y: 56,
        toJSON: () => ({}),
      }) as DOMRect;
    main.appendChild(sidebarEl);
    infoBtn.setAttribute('aria-pressed', 'true');
    return sidebarEl;
  };

  const unmountSidebar = () => {
    if (sidebarEl && sidebarEl.isConnected) sidebarEl.remove();
    sidebarEl = null;
    infoBtn.setAttribute('aria-pressed', 'false');
  };

  infoBtn.addEventListener('click', () => {
    if (sidebarEl && sidebarEl.isConnected) {
      unmountSidebar();
    } else {
      mountSidebar();
    }
  });

  return { infoBtn, getSidebar: () => sidebarEl, mountSidebar, unmountSidebar };
}

describe('polish/sidebarController (slow open & close slide+width animations)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    document.body.innerHTML = '';
    window.history.replaceState({}, '', '/messages/t/555/');
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('does NOT open sidebar on hovering "i"', () => {
    const { infoBtn, getSidebar } = createFacebookDom();
    const ctrl = createSidebarController(document, () => ({ ...DEFAULT_SETTINGS }));
    ctrl.start();

    infoBtn.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }));
    vi.advanceTimersByTime(500);
    expect(getSidebar()).toBeNull();

    ctrl.destroy();
  });

  describe('the room the panel takes from the chat list', () => {
    const open = () => {
      const dom = createFacebookDom();
      const main = document.querySelector<HTMLElement>('[role="main"]')!;
      main.style.flexGrow = '2';
      main.style.flexBasis = '616px';
      // messenger.com divides the row anew while the panel is open
      dom.infoBtn.addEventListener('click', () => {
        const opening = dom.getSidebar() !== null;
        main.style.flexGrow = opening ? '3' : '2';
        main.style.flexBasis = opening ? '932px' : '616px';
      });
      return { ...dom, main };
    };

    it('is eased while "i" opens the panel', () => {
      const { infoBtn, main } = open();
      const ctrl = createSidebarController(document, () => ({ ...DEFAULT_SETTINGS }));
      ctrl.start();

      infoBtn.click();
      ctrl.sync();
      expect(main.getAttribute('data-mui-main-flex')).toBe('moving');

      vi.advanceTimersByTime(2000);
      expect(main.hasAttribute('data-mui-main-flex')).toBe(false);
      ctrl.destroy();
    });

    it('goes back while the panel slides out, not after it', () => {
      const { infoBtn, main } = open();
      const ctrl = createSidebarController(document, () => ({ ...DEFAULT_SETTINGS }));
      ctrl.start();
      infoBtn.click();
      ctrl.sync();
      vi.advanceTimersByTime(2000);

      infoBtn.click();
      expect(main.getAttribute('data-mui-main-flex')).toBe('closed');
      expect(main.style.getPropertyValue('--mui-main-grow')).toBe('2');
      expect(main.style.getPropertyValue('--mui-main-basis')).toBe('616px');

      vi.advanceTimersByTime(1200);
      expect(main.hasAttribute('data-mui-main-flex')).toBe(false);
      expect(main.style.getPropertyValue('--mui-main-grow')).toBe('');
      ctrl.destroy();
    });

    it('does not take the share of a panel still loading for the share without it', () => {
      const { infoBtn, main, mountSidebar } = open();
      // "i" already says open and the row is divided for the panel, which is not there to be seen yet
      infoBtn.setAttribute('aria-pressed', 'true');
      main.style.flexGrow = '3';
      main.style.flexBasis = '932px';
      const ctrl = createSidebarController(document, () => ({ ...DEFAULT_SETTINGS }));
      ctrl.start();
      mountSidebar();
      ctrl.sync();

      infoBtn.click();
      expect(main.getAttribute('data-mui-main-flex')).toBe('moving');
      ctrl.destroy();
    });

    it('is left alone when the panel animation is off', () => {
      const { infoBtn, main } = open();
      const ctrl = createSidebarController(document, () => ({
        ...DEFAULT_SETTINGS,
        sidebarAnimation: false,
      }));
      ctrl.start();
      infoBtn.click();
      expect(main.hasAttribute('data-mui-main-flex')).toBe(false);
      ctrl.destroy();
    });
  });

  it('animates right sidebar entering (~540ms) with measured width and closing (~420ms) cleanly', () => {
    const { infoBtn, getSidebar } = createFacebookDom();
    const ctrl = createSidebarController(document, () => ({ ...DEFAULT_SETTINGS }));
    ctrl.start();

    // Open by clicking "i"
    infoBtn.click();
    ctrl.sync();
    const sidebar = getSidebar();
    expect(sidebar).not.toBeNull();
    expect(sidebar?.getAttribute('data-mui-right-sidebar')).toBe('true');
    expect(sidebar?.getAttribute('data-mui-sidebar-state')).toBe('entering');
    expect(sidebar?.style.getPropertyValue('--mui-rs-width')).toBe('344px');

    // Still entering at 300ms (slower animation!)
    vi.advanceTimersByTime(300);
    expect(sidebar?.getAttribute('data-mui-sidebar-state')).toBe('entering');

    // Settled to open after 540ms
    vi.advanceTimersByTime(260);
    expect(sidebar?.getAttribute('data-mui-sidebar-state')).toBe('open');

    // Close by clicking "i" -> plays slower 420ms closing animation before unmounting
    infoBtn.click();
    expect(sidebar?.getAttribute('data-mui-sidebar-state')).toBe('closing');
    vi.advanceTimersByTime(250);
    expect(getSidebar()).not.toBeNull();

    vi.advanceTimersByTime(200);
    expect(getSidebar()).toBeNull();

    ctrl.destroy();
  });

  it('still settles to "open" when the user switches thread mid open-animation and Facebook keeps the sidebar', () => {
    const { infoBtn, getSidebar } = createFacebookDom();
    const ctrl = createSidebarController(document, () => ({ ...DEFAULT_SETTINGS }));
    ctrl.start();

    infoBtn.click();
    ctrl.sync();
    expect(getSidebar()?.getAttribute('data-mui-sidebar-state')).toBe('entering');

    vi.advanceTimersByTime(200);
    window.history.replaceState({}, '', '/messages/t/777/');
    ctrl.sync();
    vi.advanceTimersByTime(1500);
    expect(getSidebar()?.getAttribute('data-mui-sidebar-state')).toBe('open');

    ctrl.destroy();
  });

  it('tags interactive tabs in the right sidebar for hover highlight & press effects and cleans up on destroy', () => {
    const { infoBtn, getSidebar } = createFacebookDom();
    const ctrl = createSidebarController(document, () => ({ ...DEFAULT_SETTINGS }));
    ctrl.start();

    infoBtn.click();
    const sidebar = getSidebar()!;
    sidebar.innerHTML = `
      <div>Thông tin về đoạn chat</div>
      <div role="button" class="rs-section-btn" aria-expanded="true"><span>Tùy chỉnh đoạn chat</span></div>
      <div role="button" class="rs-action-row"><span>Đổi tên đoạn chat</span></div>
      <div role="button" class="rs-action-row"><span>Thay đổi ảnh</span></div>
      <div role="button" class="rs-member-dots" aria-label="Menu">...</div>
    `;

    // Mock realistic widths for row vs small circular "..." button
    sidebar.querySelectorAll<HTMLElement>('.rs-section-btn, .rs-action-row').forEach((el) => {
      el.getBoundingClientRect = () =>
        ({
          width: 310,
          height: 44,
          top: 0,
          left: 0,
          right: 310,
          bottom: 44,
          x: 0,
          y: 0,
          toJSON: () => ({}),
        }) as DOMRect;
    });
    const dots = sidebar.querySelector<HTMLElement>('.rs-member-dots')!;
    dots.getBoundingClientRect = () =>
      ({
        width: 32,
        height: 32,
        top: 0,
        left: 0,
        right: 32,
        bottom: 32,
        x: 0,
        y: 0,
        toJSON: () => ({}),
      }) as DOMRect;

    ctrl.sync();

    expect(sidebar.querySelector('.rs-section-btn')?.getAttribute('data-mui-rs-item')).toBe('row');
    expect(sidebar.querySelectorAll('[data-mui-rs-item="row"]')).toHaveLength(3);
    expect(dots.getAttribute('data-mui-rs-item')).toBe('circle');

    ctrl.destroy();
    expect(sidebar.querySelectorAll('[data-mui-rs-item]')).toHaveLength(0);
  });

  it('does NOT replay entering animation when switching conversations while right sidebar is open', () => {
    const { infoBtn, getSidebar } = createFacebookDom();
    const main = document.querySelector('[role="main"]')!;
    let preferredOpen: boolean | null = null;
    const ctrl = createSidebarController(document, () => ({ ...DEFAULT_SETTINGS }), {
      getPreferredOpen: () => preferredOpen,
      onPreferredOpenChange: (next) => {
        preferredOpen = next;
      },
    });
    ctrl.start();

    // User opens right sidebar manually -> plays entering animation and persists preferredOpen=true
    infoBtn.click();
    ctrl.sync();
    expect(preferredOpen).toBe(true);
    expect(getSidebar()?.getAttribute('data-mui-sidebar-state')).toBe('entering');
    vi.advanceTimersByTime(560);
    expect(getSidebar()?.getAttribute('data-mui-sidebar-state')).toBe('open');

    // Simulate switching to another conversation where Facebook mounts a brand new right sidebar DOM node
    window.history.pushState({}, '', '/messages/t/777/');
    getSidebar()?.remove();
    const nextSidebar = document.createElement('div');
    nextSidebar.innerHTML =
      '<div>Thông tin về kênh</div><div>File phương tiện, file và liên kết</div>';
    nextSidebar.getBoundingClientRect = () =>
      ({
        width: 344,
        height: 700,
        top: 56,
        left: 900,
        right: 1244,
        bottom: 756,
        x: 900,
        y: 56,
        toJSON: () => ({}),
      }) as DOMRect;
    main.appendChild(nextSidebar);

    ctrl.onRouteChange();
    ctrl.sync();

    // Must attach instantly as "open" with NO entering animation!
    expect(nextSidebar.getAttribute('data-mui-right-sidebar')).toBe('true');
    expect(nextSidebar.getAttribute('data-mui-sidebar-state')).toBe('open');

    ctrl.destroy();
  });

  it('keeps right sidebar CLOSED across thread switches when FB auto-opens it, and keeps it OPEN when FB defaults it closed', () => {
    const { infoBtn, getSidebar, mountSidebar, unmountSidebar } = createFacebookDom();
    let preferredOpen: boolean | null = null;
    const ctrl = createSidebarController(document, () => ({ ...DEFAULT_SETTINGS }), {
      getPreferredOpen: () => preferredOpen,
      onPreferredOpenChange: (next) => {
        preferredOpen = next;
      },
    });
    ctrl.start();

    // 1. User opens, then explicitly closes the right sidebar -> preferredOpen becomes false
    infoBtn.click();
    ctrl.sync();
    vi.advanceTimersByTime(560);
    expect(preferredOpen).toBe(true);

    infoBtn.click();
    vi.advanceTimersByTime(450);
    ctrl.sync();
    expect(preferredOpen).toBe(false);
    expect(getSidebar()).toBeNull();

    // 2. Switch to another thread where Facebook auto-opens the sidebar
    window.history.pushState({}, '', '/messages/t/888/');
    const autoSidebar = mountSidebar(
      '<div>Thông tin về kênh</div><div>Quyền riêng tư và hỗ trợ</div>',
    );

    ctrl.onRouteChange();
    ctrl.sync();
    // Immediately suppressed so there is zero flash before programmatic close
    expect(autoSidebar.getAttribute('data-mui-rs-suppress')).toBe('true');

    vi.advanceTimersByTime(250);
    ctrl.sync();
    expect(autoSidebar.isConnected).toBe(false);
    expect(getSidebar()).toBeNull();
    expect(preferredOpen).toBe(false);

    // 3. Now user opens the sidebar again -> preferredOpen becomes true
    infoBtn.click();
    ctrl.sync();
    vi.advanceTimersByTime(560);
    expect(preferredOpen).toBe(true);
    expect(getSidebar()).not.toBeNull();

    // 4. Switch to another thread where Facebook defaults the sidebar closed -> auto-reopens without entering animation
    window.history.pushState({}, '', '/messages/t/999/');
    unmountSidebar();
    ctrl.onRouteChange();
    ctrl.sync();

    vi.advanceTimersByTime(250);
    ctrl.sync();
    const reopened = getSidebar();
    expect(reopened).not.toBeNull();
    expect(reopened?.getAttribute('data-mui-sidebar-state')).toBe('open');

    ctrl.destroy();
  });

  describe('when the user last closed the sidebar with "i"', () => {
    const setup = () => {
      const dom = createFacebookDom();
      const searchBtn = document.createElement('div');
      searchBtn.setAttribute('role', 'button');
      searchBtn.setAttribute('aria-label', 'Tìm kiếm');
      document.querySelector('.header')!.appendChild(searchBtn);
      const ctrl = createSidebarController(document, () => ({ ...DEFAULT_SETTINGS }), {
        getPreferredOpen: () => false,
      });
      ctrl.start();
      /** Lets every pending auto-close attempt run, syncing like the page observer does. */
      const settle = () => {
        for (let i = 0; i < 10; i++) {
          ctrl.sync();
          vi.advanceTimersByTime(100);
        }
      };
      return { ...dom, ctrl, searchBtn, settle };
    };

    it('leaves a sidebar open when the user opened it with another button', () => {
      const { ctrl, searchBtn, mountSidebar, settle } = setup();
      searchBtn.addEventListener('click', () => mountSidebar());

      searchBtn.click();
      const sidebar = document.querySelector('[role="main"]')!.lastElementChild!;
      settle();
      vi.advanceTimersByTime(5000);
      settle();

      expect(sidebar.isConnected).toBe(true);
      expect(sidebar.getAttribute('data-mui-rs-suppress')).toBeNull();
      ctrl.destroy();
    });

    it('closes that sidebar again after the user moves to another thread', () => {
      const { ctrl, searchBtn, mountSidebar, getSidebar, settle } = setup();
      searchBtn.addEventListener('click', () => mountSidebar());
      searchBtn.click();
      settle();
      expect(getSidebar()).not.toBeNull();

      window.history.pushState({}, '', '/messages/t/888/');
      ctrl.onRouteChange();
      settle();

      expect(getSidebar()).toBeNull();
      ctrl.destroy();
    });

    it('still closes a sidebar Facebook opens by itself right after the click that switched thread', () => {
      const { ctrl, mountSidebar, getSidebar, settle } = setup();
      const toast = document.createElement('a');
      document.body.appendChild(toast);
      toast.addEventListener('click', () => {
        window.history.pushState({}, '', '/messages/t/888/');
        ctrl.onRouteChange();
        mountSidebar();
      });

      toast.click();
      settle();

      expect(getSidebar()).toBeNull();
      ctrl.destroy();
    });

    it('still closes a sidebar that shows up long after the last click', () => {
      const { ctrl, searchBtn, mountSidebar, getSidebar, settle } = setup();
      searchBtn.click();
      vi.advanceTimersByTime(5000);
      mountSidebar();
      settle();

      expect(getSidebar()).toBeNull();
      ctrl.destroy();
    });
  });

  it('finds deeply nested inset visual card and tags opaque neutral wrappers on Community / Broadcast Channels', () => {
    const { infoBtn } = createFacebookDom();
    const main = document.querySelector('[role="main"]')!;

    // Build a realistic 7-level nested Broadcast Channel right sidebar with inset rounded card
    const outer = document.createElement('div');
    outer.getBoundingClientRect = () =>
      ({
        width: 356,
        height: 740,
        top: 56,
        left: 924,
        right: 1280,
        bottom: 796,
        x: 924,
        y: 56,
        toJSON: () => ({}),
      }) as DOMRect;

    let parent: HTMLElement = outer;
    for (let i = 0; i < 6; i++) {
      const wrap = document.createElement('div');
      wrap.getBoundingClientRect = () =>
        ({
          width: 356,
          height: 740,
          top: 56,
          left: 924,
          right: 1280,
          bottom: 796,
          x: 924,
          y: 56,
          toJSON: () => ({}),
        }) as DOMRect;
      parent.appendChild(wrap);
      parent = wrap;
    }

    const innerCard = document.createElement('div');
    innerCard.className = 'channel-card';
    innerCard.style.borderRadius = '16px';
    innerCard.style.backgroundColor = 'rgb(36, 37, 39)';
    innerCard.getBoundingClientRect = () =>
      ({
        width: 332,
        height: 708,
        top: 72,
        left: 936,
        right: 1268,
        bottom: 780,
        x: 936,
        y: 72,
        toJSON: () => ({}),
      }) as DOMRect;
    parent.appendChild(innerCard);

    const deepScrollSurface = document.createElement('div');
    deepScrollSurface.className = 'channel-scroll-surface';
    deepScrollSurface.style.backgroundColor = 'rgb(36, 37, 39)';
    deepScrollSurface.getBoundingClientRect = () =>
      ({
        width: 332,
        height: 680,
        top: 72,
        left: 936,
        right: 1268,
        bottom: 752,
        x: 936,
        y: 72,
        toJSON: () => ({}),
      }) as DOMRect;
    deepScrollSurface.innerHTML = `
      <div><span>Thông tin về kênh</span></div>
      <div><span>File phương tiện, file và liên kết</span></div>
      <div role="button" class="circle-action" style="background-color: rgb(58, 59, 60);">S</div>
    `;
    const circleBtn = deepScrollSurface.querySelector<HTMLElement>('.circle-action')!;
    circleBtn.getBoundingClientRect = () =>
      ({
        width: 36,
        height: 36,
        top: 150,
        left: 1000,
        right: 1036,
        bottom: 186,
        x: 1000,
        y: 150,
        toJSON: () => ({}),
      }) as DOMRect;
    innerCard.appendChild(deepScrollSurface);

    main.appendChild(outer);
    infoBtn.setAttribute('aria-label', 'Thông tin về kênh');
    infoBtn.setAttribute('aria-pressed', 'true');

    const ctrl = createSidebarController(document, () => ({ ...DEFAULT_SETTINGS }));
    ctrl.start();

    expect(outer.getAttribute('data-mui-right-sidebar')).toBe('true');
    expect(innerCard.getAttribute('data-mui-rs-card')).toBe('true');
    expect(deepScrollSurface.getAttribute('data-mui-rs-surface')).toBe('true');
    expect(circleBtn.getAttribute('data-mui-rs-surface')).toBeNull();
    expect(outer.style.getPropertyValue('--mui-rs-width')).toBe('332px');
    expect(outer.style.getPropertyValue('--mui-rs-col-width')).toBe('356px');
    expect(outer.style.getPropertyValue('--mui-rs-top')).toBe('72px');
    expect(outer.style.getPropertyValue('--mui-rs-radius')).toBe('16px');
    expect(outer.style.getPropertyValue('--mui-rs-inset-top')).toBe('16px');
    expect(outer.style.getPropertyValue('--mui-rs-inset-left')).toBe('12px');

    ctrl.destroy();
    expect(innerCard.getAttribute('data-mui-rs-card')).toBeNull();
    expect(deepScrollSurface.getAttribute('data-mui-rs-surface')).toBeNull();
  });

  it('keeps right sidebar themed when a modal sets aria-hidden="true" on the background app wrapper', () => {
    const { mountSidebar } = createFacebookDom();
    const sidebar = mountSidebar(`
      <div class="rs-card" style="border-radius: 12px; background-color: rgb(36, 37, 38);">
        <div><span>Thông tin về đoạn chat</span></div>
        <div><span>Quyền riêng tư và hỗ trợ</span></div>
      </div>
    `);
    const rsCard = sidebar.querySelector<HTMLElement>('.rs-card')!;
    rsCard.getBoundingClientRect = () =>
      ({
        width: 344,
        height: 700,
        top: 56,
        left: 900,
        right: 1244,
        bottom: 756,
        x: 900,
        y: 56,
        toJSON: () => ({}),
      }) as DOMRect;

    const ctrl = createSidebarController(document, () => ({ ...DEFAULT_SETTINGS }));
    ctrl.start();
    expect(sidebar.getAttribute('data-mui-right-sidebar')).toBe('true');

    // Simulate Facebook opening "Thông báo về đoạn chat này" modal:
    // wraps background #mount_0_0_fb with aria-hidden="true" and mounts [role="dialog"][aria-modal="true"]
    const appRoot = document.getElementById('mount_0_0_fb')!;
    appRoot.setAttribute('aria-hidden', 'true');
    const modal = document.createElement('div');
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.innerHTML = '<h2>Thông báo về đoạn chat này</h2><button>Xong</button>';
    document.body.appendChild(modal);

    const status = ctrl.sync();
    expect(status.rightSidebarOpen).toBe(true);
    expect(sidebar.getAttribute('data-mui-right-sidebar')).toBe('true');
    expect(rsCard.getAttribute('data-mui-rs-card')).toBe('true');

    ctrl.destroy();
  });

  it('keeps right sidebar themed and tags opaque surfaces when drilling into sub-tabs like "Thông báo đã đọc" or "Media and files"', () => {
    const { infoBtn, mountSidebar } = createFacebookDom();
    const sidebar = mountSidebar(`
      <div><span>Thông tin về đoạn chat</span></div>
      <div><span>Quyền riêng tư và hỗ trợ</span></div>
    `);

    const ctrl = createSidebarController(document, () => ({ ...DEFAULT_SETTINGS }));
    ctrl.start();
    expect(sidebar.getAttribute('data-mui-right-sidebar')).toBe('true');

    // 1. In-place sub-tab swap ("← Thông báo đã đọc" — top-level accordion labels disappear!)
    sidebar.innerHTML = `
      <div class="subtab-card" style="border-radius: 12px; background-color: rgb(36, 37, 38);">
        <div class="subtab-header" style="background-color: rgb(36, 37, 38);">
          <div role="button" aria-label="Quay lại">←</div>
          <h3>Thông báo đã đọc</h3>
        </div>
        <div class="subtab-body" style="background-color: rgb(36, 37, 38);">
          <span>Hiển thị thông báo đã đọc</span>
          <div role="switch" aria-checked="true" style="background-color: rgb(0, 132, 255);"></div>
        </div>
      </div>
    `;
    const subtabCard = sidebar.querySelector<HTMLElement>('.subtab-card')!;
    subtabCard.getBoundingClientRect = () =>
      ({
        width: 344,
        height: 700,
        top: 56,
        left: 900,
        right: 1244,
        bottom: 756,
        x: 900,
        y: 56,
        toJSON: () => ({}),
      }) as DOMRect;
    const subtabHeader = sidebar.querySelector<HTMLElement>('.subtab-header')!;
    subtabHeader.getBoundingClientRect = () =>
      ({
        width: 344,
        height: 56,
        top: 56,
        left: 900,
        right: 1244,
        bottom: 112,
        x: 900,
        y: 56,
        toJSON: () => ({}),
      }) as DOMRect;
    const subtabBody = sidebar.querySelector<HTMLElement>('.subtab-body')!;
    subtabBody.getBoundingClientRect = () =>
      ({
        width: 344,
        height: 644,
        top: 112,
        left: 900,
        right: 1244,
        bottom: 756,
        x: 900,
        y: 112,
        toJSON: () => ({}),
      }) as DOMRect;

    const status1 = ctrl.sync();
    expect(status1.rightSidebarOpen).toBe(true);
    expect(sidebar.getAttribute('data-mui-right-sidebar')).toBe('true');
    expect(subtabCard.getAttribute('data-mui-rs-card')).toBe('true');
    expect(subtabHeader.getAttribute('data-mui-rs-surface')).toBe('true');
    expect(subtabBody.getAttribute('data-mui-rs-surface')).toBe('true');
    expect(
      sidebar.querySelector('[role="switch"]')?.getAttribute('data-mui-rs-surface'),
    ).toBeNull();

    // 2. Fresh sub-tab column replacement (no prior data-mui-right-sidebar attr, Back button only)
    const parent = sidebar.parentElement!;
    sidebar.remove();
    const freshSubCol = document.createElement('div');
    freshSubCol.innerHTML = `
      <div class="media-card" style="border-radius: 12px; background-color: rgb(36, 37, 38);">
        <div role="button" aria-label="Back from Media and files">←</div>
        <h3>Media and files</h3>
        <div role="tablist"><div role="tab" aria-selected="true">Media</div><div role="tab">Files</div></div>
      </div>
    `;
    parent.appendChild(freshSubCol);
    infoBtn.setAttribute('aria-pressed', 'true');

    const status2 = ctrl.sync();
    expect(status2.rightSidebarOpen).toBe(true);
    expect(freshSubCol.getAttribute('data-mui-right-sidebar')).toBe('true');

    ctrl.destroy();
  });

  it('never collapses the right sidebar when clicking the "Thông tin về đoạn chat" / "Chat info" accordion inside the sidebar', () => {
    const { infoBtn, mountSidebar } = createFacebookDom();
    const sidebar = mountSidebar(`
      <div role="button" aria-label="Thông tin về đoạn chat" aria-expanded="false" data-testid="rs-chat-info-accordion">
        <span>Thông tin về đoạn chat</span>
      </div>
      <div role="button" aria-label="Chat info" aria-expanded="false" data-testid="rs-chat-info-accordion-en">
        <span>Chat info</span>
      </div>
      <div><span>Tùy chỉnh đoạn chat</span></div>
    `);

    const accordionVi = sidebar.querySelector<HTMLElement>(
      '[data-testid="rs-chat-info-accordion"]',
    )!;
    const accordionEn = sidebar.querySelector<HTMLElement>(
      '[data-testid="rs-chat-info-accordion-en"]',
    )!;
    const viClickSpy = vi.fn();
    const enClickSpy = vi.fn();
    const infoBtnClickSpy = vi.fn();
    accordionVi.addEventListener('click', viClickSpy);
    accordionEn.addEventListener('click', enClickSpy);
    infoBtn.addEventListener('click', infoBtnClickSpy);

    let preferredOpen: boolean | null = true;
    const ctrl = createSidebarController(document, () => ({ ...DEFAULT_SETTINGS }), {
      getPreferredOpen: () => preferredOpen,
      onPreferredOpenChange: (next) => {
        preferredOpen = next;
      },
    });
    ctrl.start();

    // Clicking the Vietnamese accordion label inside the right sidebar must NOT collapse the sidebar!
    const evVi = new MouseEvent('click', { bubbles: true, cancelable: true });
    accordionVi.querySelector('span')!.dispatchEvent(evVi);
    expect(evVi.defaultPrevented).toBe(false);
    expect(viClickSpy).toHaveBeenCalledTimes(1);
    expect(preferredOpen).toBe(true);
    expect(sidebar.getAttribute('data-mui-sidebar-state')).toBe('open');

    // Clicking the English "Chat info" accordion inside the right sidebar must NOT collapse either!
    const evEn = new MouseEvent('click', { bubbles: true, cancelable: true });
    accordionEn.dispatchEvent(evEn);
    expect(evEn.defaultPrevented).toBe(false);
    expect(enClickSpy).toHaveBeenCalledTimes(1);
    expect(preferredOpen).toBe(true);
    expect(sidebar.getAttribute('data-mui-sidebar-state')).toBe('open');

    vi.advanceTimersByTime(500);
    expect(infoBtnClickSpy).not.toHaveBeenCalled();

    ctrl.destroy();
  });
});
