import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  collectThreadChatPhotos,
  createMediaLightboxController,
  isChatPhotoImage,
  LIGHTBOX_MODAL_ID,
  MEDIA_CONTROLS_ID,
} from '../../src/polish/mediaLightboxController';
import { createEnterSwapController } from '../../src/polish/enterSwapController';
import { createTopBarController } from '../../src/polish/topBarController';
import { POLISH_STYLES } from '../../src/polish/polishStyles';
import { saveSettings } from '../../src/shared/settings';

function mockRect(el: Element, rect: Partial<DOMRect>): void {
  const full: DOMRect = {
    x: rect.left ?? 0,
    y: rect.top ?? 0,
    left: rect.left ?? 0,
    top: rect.top ?? 0,
    width: rect.width ?? 0,
    height: rect.height ?? 0,
    right: (rect.left ?? 0) + (rect.width ?? 0),
    bottom: (rect.top ?? 0) + (rect.height ?? 0),
    toJSON: () => ({}),
  };
  vi.spyOn(el, 'getBoundingClientRect').mockReturnValue(full);
}

describe('polish/mediaLightboxController (standalone 1B viewer)', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    Object.defineProperty(document.documentElement, 'clientWidth', { value: 1280, configurable: true });
    Object.defineProperty(document.documentElement, 'clientHeight', { value: 800, configurable: true });
    window.history.replaceState({}, '', '/messages/e2ee/t/26094117383520209/');
  });

  afterEach(() => {
    document.getElementById(LIGHTBOX_MODAL_ID)?.remove();
    document.documentElement.removeAttribute('data-mui-topbar');
    window.history.replaceState({}, '', '/');
  });

  it('identifies real chat photos (regular & E2EE blob:) while rejecting avatars, stickers, videos, external links, and theme backgrounds', () => {
    document.body.innerHTML = `
      <div role="navigation"><img id="nav-avatar" src="https://example.com/nav.jpg" /></div>
      <div id="main" role="main">
        <img id="chat-theme-bg" style="object-fit: cover;" src="https://example.com/theme.jpg" />
        <div role="grid">
          <div role="row">
            <img id="small-avatar" src="https://example.com/av.jpg" />
            <img id="emoji-img" src="https://static.xx.fbcdn.net/images/emoji.php/v9/t1/1.png" />
            <a id="ext-link" href="https://youtube.com/watch?v=123">
              <img id="ext-thumb" src="https://example.com/yt.jpg" />
            </a>
            <div id="vid-wrap" role="button" aria-label="Phát video">
              <img id="vid-poster" src="https://example.com/vid.jpg" />
            </div>
            <a id="photo-link-1" href="/messenger_media/?attachment_id=1">
              <img id="chat-photo-1" src="https://example.com/photo1.jpg" />
            </a>
            <div id="photo-btn-2" role="button">
              <img id="chat-photo-2" src="blob:https://www.facebook.com/e2ee-photo-2" />
            </div>
          </div>
        </div>
        <div data-mui-right-sidebar="true">
          <img id="rs-photo" src="https://example.com/rs.jpg" />
        </div>
      </div>
    `;

    const main = document.getElementById('main')!;
    mockRect(main, { left: 100, top: 56, width: 900, height: 744 });
    mockRect(document.getElementById('chat-theme-bg')!, { left: 100, top: 56, width: 900, height: 744 });
    mockRect(document.getElementById('small-avatar')!, { left: 120, top: 200, width: 28, height: 28 });
    mockRect(document.getElementById('emoji-img')!, { left: 200, top: 200, width: 120, height: 120 });
    mockRect(document.getElementById('ext-thumb')!, { left: 200, top: 240, width: 260, height: 150 });
    mockRect(document.getElementById('vid-poster')!, { left: 200, top: 280, width: 260, height: 180 });
    mockRect(document.getElementById('chat-photo-1')!, { left: 200, top: 300, width: 280, height: 210 });
    mockRect(document.getElementById('chat-photo-2')!, { left: 200, top: 520, width: 300, height: 220 });
    mockRect(document.getElementById('rs-photo')!, { left: 1020, top: 100, width: 140, height: 140 });

    expect(isChatPhotoImage(document.getElementById('chat-theme-bg') as HTMLImageElement, main)).toBe(false);
    expect(isChatPhotoImage(document.getElementById('small-avatar') as HTMLImageElement, main)).toBe(false);
    expect(isChatPhotoImage(document.getElementById('emoji-img') as HTMLImageElement, main)).toBe(false);
    expect(isChatPhotoImage(document.getElementById('ext-thumb') as HTMLImageElement, main)).toBe(false);
    expect(isChatPhotoImage(document.getElementById('vid-poster') as HTMLImageElement, main)).toBe(false);
    expect(isChatPhotoImage(document.getElementById('rs-photo') as HTMLImageElement, main)).toBe(false);

    expect(isChatPhotoImage(document.getElementById('chat-photo-1') as HTMLImageElement, main)).toBe(true);
    expect(isChatPhotoImage(document.getElementById('chat-photo-2') as HTMLImageElement, main)).toBe(true);

    const entries = collectThreadChatPhotos(document);
    expect(entries.map((e) => e.src)).toEqual([
      'https://example.com/photo1.jpg',
      'blob:https://www.facebook.com/e2ee-photo-2',
    ]);
  });

  it('intercepts left-click on chat photos to open standalone modal with zoom, pan, rotate, arrow nav, Shift+Click bypass, and Open-in-Facebook fallback', () => {
    document.body.innerHTML = `
      <div id="main" role="main">
        <div role="grid">
          <div role="row">
            <a id="trigger-1" href="/messenger_media/?attachment_id=1">
              <img id="photo-1" src="https://example.com/photo1.jpg" />
            </a>
            <div id="trigger-2" role="button">
              <img id="photo-2" src="blob:https://www.facebook.com/photo2" />
            </div>
          </div>
        </div>
      </div>
    `;

    const main = document.getElementById('main')!;
    const trigger1 = document.getElementById('trigger-1')!;
    const photo1 = document.getElementById('photo-1') as HTMLImageElement;
    const photo2 = document.getElementById('photo-2') as HTMLImageElement;
    mockRect(main, { left: 100, top: 56, width: 900, height: 744 });
    mockRect(photo1, { left: 200, top: 200, width: 280, height: 210 });
    mockRect(photo2, { left: 200, top: 440, width: 280, height: 210 });

    const nativeClickSpy = vi.fn((e: Event) => e.preventDefault());
    trigger1.addEventListener('click', nativeClickSpy);

    const ctrl = createMediaLightboxController(document, { isEnabled: () => true });
    ctrl.start();

    // Shift+Click bypasses standalone lightbox -> fires native Facebook handler
    photo1.dispatchEvent(new MouseEvent('click', { button: 0, shiftKey: true, bubbles: true, cancelable: true }));
    expect(nativeClickSpy).toHaveBeenCalledTimes(1);
    expect(document.getElementById(LIGHTBOX_MODAL_ID)).toBeNull();

    // Normal left-click opens our standalone fullscreen modal without firing Facebook's native handler
    photo1.dispatchEvent(new MouseEvent('click', { button: 0, bubbles: true, cancelable: true }));
    expect(nativeClickSpy).toHaveBeenCalledTimes(1);

    const modal = document.getElementById(LIGHTBOX_MODAL_ID)!;
    expect(modal).not.toBeNull();
    const img = modal.querySelector<HTMLImageElement>('.mui-lb-img')!;
    expect(img.src).toBe('https://example.com/photo1.jpg');
    expect(modal.querySelector('.mui-lb-counter')?.textContent).toBe('1 / 2');

    const rail = document.getElementById(MEDIA_CONTROLS_ID)!;
    expect(rail.getAttribute('aria-orientation')).toBe('vertical');
    expect(rail.querySelector('.mui-ml-zoom')?.textContent).toBe('100%');
    expect(rail.querySelector('[aria-label="Rotate left 90 degrees"]')).toBeNull();
    expect(rail.querySelector('[aria-label="Reset image view"]')).toBeNull();
    expect(rail.querySelector('[aria-label="Rotate 90 degrees"]')).not.toBeNull();

    // Wheel zoom on stage
    const stage = modal.querySelector<HTMLElement>('.mui-lb-stage')!;
    stage.dispatchEvent(
      new WheelEvent('wheel', { deltaY: -300, clientX: 640, clientY: 400, bubbles: true, cancelable: true }),
    );
    expect(img.getAttribute('data-zoomed')).toBe('true');
    expect(img.style.transform).toContain('scale(');

    // Drag to pan while zoomed
    const PointerCtor = typeof PointerEvent !== 'undefined' ? PointerEvent : MouseEvent;
    img.dispatchEvent(new PointerCtor('pointerdown', { button: 0, clientX: 500, clientY: 400, bubbles: true }));
    window.dispatchEvent(new PointerCtor('pointermove', { clientX: 560, clientY: 440, bubbles: true }));
    expect(img.style.transform).toContain('translate3d(60px, 40px, 0)');
    window.dispatchEvent(new PointerCtor('pointerup', { bubbles: true }));

    // Keyboard R rotates +90deg, 0 resets
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'r', bubbles: true, cancelable: true }));
    expect(img.style.transform).toContain('rotate(90deg)');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: '0', bubbles: true, cancelable: true }));
    expect(rail.querySelector('.mui-ml-zoom')?.textContent).toBe('100%');
    expect(img.style.transform).toContain('rotate(0deg)');

    // Double-click toggles 100% <-> 220%
    img.dispatchEvent(new MouseEvent('dblclick', { clientX: 640, clientY: 400, bubbles: true, cancelable: true }));
    expect(rail.querySelector('.mui-ml-zoom')?.textContent).toBe('220%');
    img.dispatchEvent(new MouseEvent('dblclick', { clientX: 640, clientY: 400, bubbles: true, cancelable: true }));
    expect(rail.querySelector('.mui-ml-zoom')?.textContent).toBe('100%');

    // ArrowRight switches to second photo (E2EE blob:) and updates counter
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
    expect(img.src).toBe('blob:https://www.facebook.com/photo2');
    expect(modal.querySelector('.mui-lb-counter')?.textContent).toBe('2 / 2');

    // ArrowLeft back to photo 1, then click "Facebook" button -> closes our modal & triggers native click
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true, cancelable: true }));
    modal.querySelector<HTMLButtonElement>('[aria-label="Open in Facebook viewer"]')!.click();
    expect(document.getElementById(LIGHTBOX_MODAL_ID)).toBeNull();
    expect(nativeClickSpy).toHaveBeenCalledTimes(2);

    // Reopen and close via Escape
    photo1.dispatchEvent(new MouseEvent('click', { button: 0, bubbles: true, cancelable: true }));
    expect(document.getElementById(LIGHTBOX_MODAL_ID)).not.toBeNull();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    expect(document.getElementById(LIGHTBOX_MODAL_ID)).toBeNull();

    ctrl.destroy();
  });

  it('suspends topBarController collapse on /messenger_media so Share/Download buttons never clip off the top edge', () => {
    document.body.innerHTML = `
      <div id="mount_0_0_fb">
        <div role="banner" style="height: 56px;">Banner</div>
        <div id="media-main" role="main" style="padding-top: 56px;">Media Viewer</div>
      </div>
    `;
    window.history.replaceState({}, '', '/messenger_media/?attachment_id=123');

    const topCtrl = createTopBarController(document, { getMode: () => 'hidden' });
    topCtrl.start();

    expect(document.documentElement.getAttribute('data-mui-topbar')).toBe('visible');
    expect(document.getElementById('media-main')?.getAttribute('data-mui-fb-workspace-top')).toBeNull();

    window.history.replaceState({}, '', '/messages/t/1/');
    topCtrl.sync();
    expect(document.documentElement.getAttribute('data-mui-topbar')).toBe('hidden');

    topCtrl.destroy();
  });
});

describe('polish/enterSwapController', () => {
  beforeEach(() => {
    document.body.innerHTML = `
      <div role="navigation">
        <div role="textbox" contenteditable="true" id="nav-box"></div>
      </div>
      <div role="main">
        <div class="composer">
          <div role="textbox" contenteditable="true" id="chat-composer"></div>
          <div role="button" id="send-btn" aria-label="Nhấn Enter để gửi">Send</div>
        </div>
      </div>
    `;
  });

  it('converts plain Enter into Shift+Enter newline and sends on Cmd+Enter / Ctrl+Enter', () => {
    const composer = document.getElementById('chat-composer')!;
    const sendBtn = document.getElementById('send-btn')!;
    const sendSpy = vi.fn();
    sendBtn.addEventListener('click', sendSpy);

    const receivedKeys: Array<{ key: string; shiftKey: boolean }> = [];
    composer.addEventListener('keydown', (e) => {
      receivedKeys.push({ key: e.key, shiftKey: e.shiftKey });
      if (e.shiftKey && e.key === 'Enter') {
        e.preventDefault();
      }
    });

    const ctrl = createEnterSwapController(document, { isEnabled: () => true });
    ctrl.start();

    const enterEvt = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
    composer.dispatchEvent(enterEvt);
    expect(enterEvt.defaultPrevented).toBe(true);
    expect(receivedKeys).toEqual([{ key: 'Enter', shiftKey: true }]);
    expect(sendSpy).not.toHaveBeenCalled();

    const cmdEnter = new KeyboardEvent('keydown', {
      key: 'Enter',
      metaKey: true,
      bubbles: true,
      cancelable: true,
    });
    composer.dispatchEvent(cmdEnter);
    expect(cmdEnter.defaultPrevented).toBe(true);
    expect(sendSpy).toHaveBeenCalledTimes(1);

    const ctrlEnter = new KeyboardEvent('keydown', {
      key: 'Enter',
      ctrlKey: true,
      bubbles: true,
      cancelable: true,
    });
    composer.dispatchEvent(ctrlEnter);
    expect(ctrlEnter.defaultPrevented).toBe(true);
    expect(sendSpy).toHaveBeenCalledTimes(2);

    sendBtn.remove();
    receivedKeys.length = 0;
    composer.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, bubbles: true, cancelable: true }),
    );
    expect(receivedKeys).toEqual([{ key: 'Enter', shiftKey: false }]);

    ctrl.destroy();
  });

  it('ignores IME composition, mention autocomplete listboxes, and non-main textboxes', () => {
    const composer = document.getElementById('chat-composer')!;
    const navBox = document.getElementById('nav-box')!;
    const ctrl = createEnterSwapController(document, { isEnabled: () => true });
    ctrl.start();

    const imeEvt = new KeyboardEvent('keydown', {
      key: 'Enter',
      isComposing: true,
      bubbles: true,
      cancelable: true,
    });
    composer.dispatchEvent(imeEvt);
    expect(imeEvt.defaultPrevented).toBe(false);

    const navEvt = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
    navBox.dispatchEvent(navEvt);
    expect(navEvt.defaultPrevented).toBe(false);

    const listbox = document.createElement('div');
    listbox.setAttribute('role', 'listbox');
    document.body.appendChild(listbox);
    const acEvt = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
    composer.dispatchEvent(acEvt);
    expect(acEvt.defaultPrevented).toBe(false);

    ctrl.destroy();
  });
});

describe('settings & CSS for reading width and standalone media lightbox', () => {
  it('validates readingWidth modes cleanly', async () => {
    expect((await saveSettings({ readingWidth: 'comfortable' })).readingWidth).toBe('comfortable');
    expect((await saveSettings({ readingWidth: 'compact' })).readingWidth).toBe('compact');
    expect((await saveSettings({ readingWidth: 'invalid' as 'full' })).readingWidth).toBe('full');
  });

  it('includes centered reading widths, standalone lightbox modal, vertical right-side rail, and excludes removed font scaling', () => {
    expect(POLISH_STYLES).not.toContain('data-mui-font-scaled');
    expect(POLISH_STYLES).toContain('html[data-mui-plus="on"][data-mui-reading-width="comfortable"]');
    expect(POLISH_STYLES).toContain('--mui-reading-max-w: 720px;');
    expect(POLISH_STYLES).toContain('--mui-reading-max-w: 580px;');
    expect(POLISH_STYLES).toContain('[data-mui-msg-stream="true"] > div');
    expect(POLISH_STYLES).toContain('#mui-lightbox-modal');
    expect(POLISH_STYLES).toContain('#mui-media-controls');
    expect(POLISH_STYLES).toContain('flex-direction: column;');
    expect(POLISH_STYLES).toContain('right: 18px;');
  });
});
