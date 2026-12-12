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

  infoBtn.addEventListener('click', () => {
    if (sidebarEl && sidebarEl.isConnected) {
      sidebarEl.remove();
      sidebarEl = null;
      infoBtn.setAttribute('aria-pressed', 'false');
    } else {
      sidebarEl = document.createElement('div');
      sidebarEl.innerHTML = '<div>Thông tin về đoạn chat</div><div>Tùy chỉnh đoạn chat</div>';
      sidebarEl.getBoundingClientRect = () =>
        ({ width: 344, height: 700, top: 56, left: 900, right: 1244, bottom: 756, x: 900, y: 56, toJSON: () => ({}) }) as DOMRect;
      main.appendChild(sidebarEl);
      infoBtn.setAttribute('aria-pressed', 'true');
    }
  });

  return { infoBtn, getSidebar: () => sidebarEl };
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
});
