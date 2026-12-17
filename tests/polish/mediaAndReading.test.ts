import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  createMediaLightboxController,
  findLightboxImage,
  MEDIA_CONTROLS_ID,
} from '../../src/polish/mediaLightboxController';
import { createEnterSwapController } from '../../src/polish/enterSwapController';
import { createTopBarController } from '../../src/polish/topBarController';
import { POLISH_STYLES } from '../../src/polish/polishStyles';
import { saveSettings } from '../../src/shared/settings';
import { ROUTE_BRIDGE_EVENT } from '../../src/core/routeGuard';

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

describe('polish/mediaLightboxController', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    Object.defineProperty(document.documentElement, 'clientWidth', { value: 1280, configurable: true });
    Object.defineProperty(document.documentElement, 'clientHeight', { value: 800, configurable: true });
    window.history.replaceState({}, '', '/messenger_media/?attachment_id=101');
  });

  afterEach(() => {
    document.getElementById(MEDIA_CONTROLS_ID)?.remove();
    document.documentElement.removeAttribute('data-mui-topbar');
    window.history.replaceState({}, '', '/');
  });

  it('picks strictly the foreground photo and rejects larger blurred backdrops, chat theme images, avatars, and videos', () => {
    document.body.innerHTML = `
      <div role="navigation"><img id="nav-avatar" src="https://example.com/nav.jpg" /></div>
      <div role="main">
        <img id="chat-theme-bg" style="object-fit: cover; pointer-events: none;" src="https://example.com/theme.jpg" />
        <div role="grid"><div role="row"><img id="bubble-img" src="https://example.com/bubble.jpg" /></div></div>
      </div>
      <div role="dialog" id="lb-dialog">
        <button aria-label="Tải xuống">DL</button>
        <img id="blurred-backdrop" style="filter: blur(28px); object-fit: cover;" src="https://example.com/photo1.jpg" />
        <img id="aria-hidden-bg" aria-hidden="true" src="https://example.com/photo1.jpg" />
        <img id="thumb" src="https://example.com/thumb.jpg" />
        <img id="main-photo" data-visualcompletion="media-vc-image" src="https://example.com/photo1.jpg" />
      </div>
    `;
    const dialog = document.getElementById('lb-dialog')!;
    const navAvatar = document.getElementById('nav-avatar')!;
    const chatThemeBg = document.getElementById('chat-theme-bg')!;
    const bubbleImg = document.getElementById('bubble-img')!;
    const blurredBackdrop = document.getElementById('blurred-backdrop')!;
    const ariaHiddenBg = document.getElementById('aria-hidden-bg')!;
    const thumb = document.getElementById('thumb')!;
    const mainPhoto = document.getElementById('main-photo') as HTMLImageElement;

    mockRect(dialog, { left: 0, top: 0, width: 1280, height: 800 });
    mockRect(navAvatar, { left: 20, top: 80, width: 200, height: 200 });
    mockRect(chatThemeBg, { left: 320, top: 56, width: 960, height: 744 });
    mockRect(bubbleImg, { left: 420, top: 200, width: 320, height: 280 });
    // Backdrop is LARGER than the displayed photo — must NEVER be picked!
    mockRect(blurredBackdrop, { left: 0, top: 0, width: 1280, height: 800 });
    mockRect(ariaHiddenBg, { left: 0, top: 0, width: 1280, height: 800 });
    mockRect(thumb, { left: 300, top: 720, width: 64, height: 64 });
    mockRect(mainPhoto, { left: 280, top: 90, width: 720, height: 520 });

    // Works on /messenger_media/
    expect(findLightboxImage(document)).toBe(mainPhoto);

    // ALSO works on personal / E2EE chat routes (/messages/t/... and /messages/e2ee/t/...) when modal is open!
    window.history.replaceState({}, '', '/messages/e2ee/t/999111/');
    expect(findLightboxImage(document)).toBe(mainPhoto);

    // When modal closes on /messages/e2ee/t/... -> returns null (never triggers on chat theme or message bubbles!)
    dialog.remove();
    expect(findLightboxImage(document)).toBeNull();

    // Back on media route with a visible <video> -> skips image lightbox controls
    window.history.replaceState({}, '', '/messenger_media/?attachment_id=102');
    const video = document.createElement('video');
    document.body.appendChild(video);
    mockRect(video, { left: 240, top: 80, width: 640, height: 360 });
    expect(findLightboxImage(document)).toBeNull();
  });

  it('renders vertical right-edge toolbar and supports wheel zoom, double-click, drag pan, +/-90deg rotate, shortcuts, and cleanup', () => {
    document.body.innerHTML = `
      <div role="dialog" id="stage">
        <button aria-label="Download">DL</button>
        <img id="main-photo" data-visualcompletion="media-vc-image" src="https://example.com/photo1.jpg" />
      </div>
    `;
    const stage = document.getElementById('stage')!;
    const img = document.getElementById('main-photo') as HTMLImageElement;
    mockRect(stage, { left: 0, top: 0, width: 1280, height: 800 });
    mockRect(img, { left: 200, top: 80, width: 760, height: 520 });

    const ctrl = createMediaLightboxController(document, { isEnabled: () => true });
    ctrl.start();

    const bar = document.getElementById(MEDIA_CONTROLS_ID)!;
    expect(bar).not.toBeNull();
    expect(bar.getAttribute('aria-orientation')).toBe('vertical');
    expect(stage.getAttribute('data-mui-lightbox-root')).toBe('true');
    expect(bar.querySelector('.mui-ml-zoom')?.textContent).toBe('100%');
    const resetBtn = bar.querySelector<HTMLButtonElement>('.mui-ml-reset')!;
    expect(resetBtn.disabled).toBe(true);

    // Scroll wheel zoom in
    const wheelEvent = new WheelEvent('wheel', {
      deltaY: -300,
      clientX: 400,
      clientY: 300,
      bubbles: true,
      cancelable: true,
    });
    img.dispatchEvent(wheelEvent);
    expect(wheelEvent.defaultPrevented).toBe(true);
    expect(img.getAttribute('data-mui-lightbox-zoomed')).toBe('true');
    expect(img.style.transform).toContain('scale(');
    expect(img.style.transformOrigin).toBe('center center');
    expect(resetBtn.disabled).toBe(false);

    // Drag to pan while zoomed
    const PointerCtor = typeof PointerEvent !== 'undefined' ? PointerEvent : MouseEvent;
    img.dispatchEvent(new PointerCtor('pointerdown', { button: 0, clientX: 300, clientY: 300, bubbles: true }));
    expect(img.getAttribute('data-mui-lightbox-dragging')).toBe('true');
    window.dispatchEvent(new PointerCtor('pointermove', { clientX: 360, clientY: 340, bubbles: true }));
    expect(img.style.transform).toContain('translate(60px, 40px)');
    window.dispatchEvent(new PointerCtor('pointerup', { bubbles: true }));
    expect(img.getAttribute('data-mui-lightbox-dragging')).toBeNull();

    // Keyboard R rotates +90deg, Shift+R rotates -90deg back to 0deg
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'r', bubbles: true, cancelable: true }));
    expect(img.style.transform).toContain('rotate(90deg)');
    document.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'R', shiftKey: true, bubbles: true, cancelable: true }),
    );
    expect(img.style.transform).toContain('rotate(0deg)');

    // Keyboard 0 resets zoom & pan
    document.dispatchEvent(new KeyboardEvent('keydown', { key: '0', bubbles: true, cancelable: true }));
    expect(bar.querySelector('.mui-ml-zoom')?.textContent).toBe('100%');
    expect(img.style.transform).toBe('');
    expect(resetBtn.disabled).toBe(true);

    // Double-click toggles 100% <-> 200%
    img.dispatchEvent(new MouseEvent('dblclick', { clientX: 400, clientY: 300, bubbles: true, cancelable: true }));
    expect(bar.querySelector('.mui-ml-zoom')?.textContent).toBe('200%');
    img.dispatchEvent(new MouseEvent('dblclick', { clientX: 400, clientY: 300, bubbles: true, cancelable: true }));
    expect(bar.querySelector('.mui-ml-zoom')?.textContent).toBe('100%');

    // Toolbar buttons zoom & rotate, then switching photo query resets cleanly
    bar.querySelector<HTMLButtonElement>('[aria-label="Zoom in"]')!.click();
    bar.querySelector<HTMLButtonElement>('[aria-label="Rotate right 90 degrees"]')!.click();
    expect(bar.querySelector('.mui-ml-zoom')?.textContent).toBe('135%');
    expect(img.style.transform).toContain('rotate(90deg)');

    window.history.pushState({}, '', '/messenger_media/?attachment_id=999');
    window.dispatchEvent(new CustomEvent(ROUTE_BRIDGE_EVENT));
    expect(bar.querySelector('.mui-ml-zoom')?.textContent).toBe('100%');
    expect(img.style.transform).toBe('');

    // Closing dialog & leaving media route cleans up toolbar & attributes
    stage.remove();
    window.history.pushState({}, '', '/messages/t/123/');
    ctrl.sync();
    expect(document.getElementById(MEDIA_CONTROLS_ID)).toBeNull();
    expect(img.getAttribute('data-mui-lightbox-img')).toBeNull();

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

    // On /messenger_media -> topbar collapse is suspended so --header-height stays 56px and media-main is untouched!
    expect(document.documentElement.getAttribute('data-mui-topbar')).toBe('visible');
    expect(document.getElementById('media-main')?.getAttribute('data-mui-fb-workspace-top')).toBeNull();

    // Back on /messages/t/1/ -> user's 'hidden' top bar mode resumes immediately
    window.history.replaceState({}, '', '/messages/t/1/');
    topCtrl.sync();
    expect(document.documentElement.getAttribute('data-mui-topbar')).toBe('hidden');

    topCtrl.destroy();
  });

  it('detects E2EE /messages/e2ee/t/* lightbox via hit-test even when the blob: image has pointer-events: none and no role="dialog"', () => {
    window.history.replaceState({}, '', '/messages/e2ee/t/26094117383520209/');
    document.body.innerHTML = `
      <div id="mount_0_0_fb">
        <div id="nav" role="navigation" data-mui-left-surface="true">Left rail</div>
        <div id="main" role="main"><div role="grid"><div role="row">Msg</div></div></div>
        <div id="e2ee-overlay" style="position: fixed; inset: 0;">
          <div id="gesture-layer">
            <img id="e2ee-photo" style="pointer-events: none;" src="blob:https://www.facebook.com/abc-123" />
          </div>
        </div>
      </div>
    `;

    const nav = document.getElementById('nav')!;
    const main = document.getElementById('main')!;
    const overlay = document.getElementById('e2ee-overlay')!;
    const gesture = document.getElementById('gesture-layer')!;
    const photo = document.getElementById('e2ee-photo') as HTMLImageElement;

    mockRect(nav, { left: 12, top: 72, width: 92, height: 700 });
    mockRect(main, { left: 116, top: 56, width: 1150, height: 744 });
    mockRect(overlay, { left: 0, top: 0, width: 1280, height: 800 });
    mockRect(gesture, { left: 0, top: 0, width: 1280, height: 800 });
    mockRect(photo, { left: 160, top: 60, width: 960, height: 620 });

    const origElementsFromPoint = document.elementsFromPoint;
    document.elementsFromPoint = vi.fn((x: number) => {
      // Left edge probe hits the fullscreen overlay covering [role="navigation"]
      if (x < 120) return [overlay, nav];
      // Center probe hits gesture layer (photo skipped because pointer-events: none!)
      return [gesture, overlay, main];
    });

    try {
      const ctrl = createMediaLightboxController(document, { isEnabled: () => true });
      ctrl.start();
      expect(findLightboxImage(document)).toBe(photo);
      expect(document.getElementById(MEDIA_CONTROLS_ID)).not.toBeNull();
      expect(overlay.getAttribute('data-mui-lightbox-root')).toBe('true');

      // When overlay closes (left sidebar uncovered again) -> cleans up cleanly
      document.elementsFromPoint = vi.fn(() => [nav]);
      overlay.remove();
      ctrl.sync();
      expect(document.getElementById(MEDIA_CONTROLS_ID)).toBeNull();
      ctrl.destroy();
    } finally {
      document.elementsFromPoint = origElementsFromPoint;
    }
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

    // Plain Enter -> prevented and converted to Shift+Enter
    const enterEvt = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
    composer.dispatchEvent(enterEvt);
    expect(enterEvt.defaultPrevented).toBe(true);
    expect(receivedKeys).toEqual([{ key: 'Enter', shiftKey: true }]);
    expect(sendSpy).not.toHaveBeenCalled();

    // Cmd+Enter -> clicks native send button
    const cmdEnter = new KeyboardEvent('keydown', {
      key: 'Enter',
      metaKey: true,
      bubbles: true,
      cancelable: true,
    });
    composer.dispatchEvent(cmdEnter);
    expect(cmdEnter.defaultPrevented).toBe(true);
    expect(sendSpy).toHaveBeenCalledTimes(1);

    // Ctrl+Enter -> clicks native send button
    const ctrlEnter = new KeyboardEvent('keydown', {
      key: 'Enter',
      ctrlKey: true,
      bubbles: true,
      cancelable: true,
    });
    composer.dispatchEvent(ctrlEnter);
    expect(ctrlEnter.defaultPrevented).toBe(true);
    expect(sendSpy).toHaveBeenCalledTimes(2);

    // Without native send button -> falls back to dispatching synthetic plain Enter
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

    // IME composing -> untouched
    const imeEvt = new KeyboardEvent('keydown', {
      key: 'Enter',
      isComposing: true,
      bubbles: true,
      cancelable: true,
    });
    composer.dispatchEvent(imeEvt);
    expect(imeEvt.defaultPrevented).toBe(false);

    // Textbox outside [role="main"] -> untouched
    const navEvt = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
    navBox.dispatchEvent(navEvt);
    expect(navEvt.defaultPrevented).toBe(false);

    // Mention / emoji autocomplete [role="listbox"] visible -> untouched
    const listbox = document.createElement('div');
    listbox.setAttribute('role', 'listbox');
    document.body.appendChild(listbox);
    const acEvt = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
    composer.dispatchEvent(acEvt);
    expect(acEvt.defaultPrevented).toBe(false);

    ctrl.destroy();
  });
});

describe('settings & CSS for reading width and vertical media lightbox', () => {
  it('validates readingWidth modes cleanly', async () => {
    expect((await saveSettings({ readingWidth: 'comfortable' })).readingWidth).toBe('comfortable');
    expect((await saveSettings({ readingWidth: 'compact' })).readingWidth).toBe('compact');
    expect((await saveSettings({ readingWidth: 'invalid' as 'full' })).readingWidth).toBe('full');
  });

  it('includes centered reading widths, vertical right-side lightbox rail, dialog header-height guard, and excludes removed font scaling', () => {
    expect(POLISH_STYLES).not.toContain('data-mui-font-scaled');
    expect(POLISH_STYLES).toContain('html[data-mui-plus="on"][data-mui-reading-width="comfortable"]');
    expect(POLISH_STYLES).toContain('--mui-reading-max-w: 720px;');
    expect(POLISH_STYLES).toContain('--mui-reading-max-w: 580px;');
    expect(POLISH_STYLES).toContain('[data-mui-msg-stream="true"] > div');
    expect(POLISH_STYLES).toContain('#mui-media-controls');
    expect(POLISH_STYLES).toContain('flex-direction: column;');
    expect(POLISH_STYLES).toContain('right: 18px;');
    expect(POLISH_STYLES).toContain('[data-mui-lightbox-root="true"]');
  });
});
