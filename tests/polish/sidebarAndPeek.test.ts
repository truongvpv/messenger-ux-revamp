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
  const infoBtn = document.querySelector<HTMLElement>('[aria-label="Thông tin về cuộc trò chuyện"]')!;
  let sidebarEl: HTMLElement | null = null;

  const mountSidebar = (html = '<div>Thông tin về đoạn chat</div><div>Tùy chỉnh đoạn chat</div>') => {
    if (sidebarEl && sidebarEl.isConnected) sidebarEl.remove();
    sidebarEl = document.createElement('div');
    sidebarEl.innerHTML = html;
    sidebarEl.getBoundingClientRect = () =>
      ({ width: 344, height: 700, top: 56, left: 900, right: 1244, bottom: 756, x: 900, y: 56, toJSON: () => ({}) }) as DOMRect;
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
        ({ width: 310, height: 44, top: 0, left: 0, right: 310, bottom: 44, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect;
    });
    const dots = sidebar.querySelector<HTMLElement>('.rs-member-dots')!;
    dots.getBoundingClientRect = () =>
      ({ width: 32, height: 32, top: 0, left: 0, right: 32, bottom: 32, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect;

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
    nextSidebar.innerHTML = '<div>Thông tin về kênh</div><div>File phương tiện, file và liên kết</div>';
    nextSidebar.getBoundingClientRect = () =>
      ({ width: 344, height: 700, top: 56, left: 900, right: 1244, bottom: 756, x: 900, y: 56, toJSON: () => ({}) }) as DOMRect;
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
    const autoSidebar = mountSidebar('<div>Thông tin về kênh</div><div>Quyền riêng tư và hỗ trợ</div>');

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

  it('finds deeply nested inset visual card and tags opaque neutral wrappers on Community / Broadcast Channels', () => {
    const { infoBtn } = createFacebookDom();
    const main = document.querySelector('[role="main"]')!;

    // Build a realistic 7-level nested Broadcast Channel right sidebar with inset rounded card
    const outer = document.createElement('div');
    outer.getBoundingClientRect = () =>
      ({ width: 356, height: 740, top: 56, left: 924, right: 1280, bottom: 796, x: 924, y: 56, toJSON: () => ({}) }) as DOMRect;

    let parent: HTMLElement = outer;
    for (let i = 0; i < 6; i++) {
      const wrap = document.createElement('div');
      wrap.getBoundingClientRect = () =>
        ({ width: 356, height: 740, top: 56, left: 924, right: 1280, bottom: 796, x: 924, y: 56, toJSON: () => ({}) }) as DOMRect;
      parent.appendChild(wrap);
      parent = wrap;
    }

    const innerCard = document.createElement('div');
    innerCard.className = 'channel-card';
    innerCard.style.borderRadius = '16px';
    innerCard.style.backgroundColor = 'rgb(36, 37, 39)';
    innerCard.getBoundingClientRect = () =>
      ({ width: 332, height: 708, top: 72, left: 936, right: 1268, bottom: 780, x: 936, y: 72, toJSON: () => ({}) }) as DOMRect;
    parent.appendChild(innerCard);

    const deepScrollSurface = document.createElement('div');
    deepScrollSurface.className = 'channel-scroll-surface';
    deepScrollSurface.style.backgroundColor = 'rgb(36, 37, 39)';
    deepScrollSurface.getBoundingClientRect = () =>
      ({ width: 332, height: 680, top: 72, left: 936, right: 1268, bottom: 752, x: 936, y: 72, toJSON: () => ({}) }) as DOMRect;
    deepScrollSurface.innerHTML = `
      <div><span>Thông tin về kênh</span></div>
      <div><span>File phương tiện, file và liên kết</span></div>
      <div role="button" class="circle-action" style="background-color: rgb(58, 59, 60);">S</div>
    `;
    const circleBtn = deepScrollSurface.querySelector<HTMLElement>('.circle-action')!;
    circleBtn.getBoundingClientRect = () =>
      ({ width: 36, height: 36, top: 150, left: 1000, right: 1036, bottom: 186, x: 1000, y: 150, toJSON: () => ({}) }) as DOMRect;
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
});
