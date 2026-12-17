import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  createMediaLightboxController,
  findLightboxImage,
  MEDIA_CONTROLS_ID,
} from '../../src/polish/mediaLightboxController';
import { createEnterSwapController } from '../../src/polish/enterSwapController';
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
    window.history.replaceState({}, '', '/messenger_media/?attachment_id=101');
  });

  afterEach(() => {
    document.getElementById(MEDIA_CONTROLS_ID)?.remove();
    window.history.replaceState({}, '', '/');
  });

  it('activates only on /messenger_media, finds main image while skipping avatars and videos', () => {
    document.body.innerHTML = `
      <div role="navigation"><img id="nav-avatar" src="https://example.com/nav.jpg" /></div>
      <div role="dialog">
        <img id="thumb" src="https://example.com/thumb.jpg" />
        <img id="main-photo" data-visualcompletion="media-vc-image" src="https://example.com/photo1.jpg" />
      </div>
    `;
    const navAvatar = document.getElementById('nav-avatar')!;
    const thumb = document.getElementById('thumb')!;
    const mainPhoto = document.getElementById('main-photo') as HTMLImageElement;

    mockRect(navAvatar, { left: 20, top: 80, width: 200, height: 200 });
    mockRect(thumb, { left: 300, top: 720, width: 64, height: 64 });
    mockRect(mainPhoto, { left: 240, top: 80, width: 800, height: 540 });

    expect(findLightboxImage(document)).toBe(mainPhoto);

    // On a regular thread route -> returns null
    window.history.replaceState({}, '', '/messages/t/123/');
    expect(findLightboxImage(document)).toBeNull();

    // Back on media route with a visible <video> -> skips image lightbox controls
    window.history.replaceState({}, '', '/messenger_media/?attachment_id=102');
    const video = document.createElement('video');
    document.querySelector('[role="dialog"]')!.appendChild(video);
    mockRect(video, { left: 240, top: 80, width: 640, height: 360 });
    expect(findLightboxImage(document)).toBeNull();
  });

  it('supports wheel zoom, double-click toggle, drag pan, +/-90deg rotation, shortcuts, photo-switch reset, and cleanup', () => {
    document.body.innerHTML = `
      <div role="dialog" id="stage">
        <img id="main-photo" data-visualcompletion="media-vc-image" src="https://example.com/photo1.jpg" />
      </div>
    `;
    const img = document.getElementById('main-photo') as HTMLImageElement;
    mockRect(img, { left: 200, top: 80, width: 760, height: 520 });

    const ctrl = createMediaLightboxController(document, { isEnabled: () => true });
    ctrl.start();

    const bar = document.getElementById(MEDIA_CONTROLS_ID)!;
    expect(bar).not.toBeNull();
    expect(bar.querySelector('.mui-ml-zoom')?.textContent).toBe('100%');
    const resetBtn = bar.querySelector<HTMLButtonElement>('.mui-ml-reset')!;
    expect(resetBtn.disabled).toBe(true);

    // Scroll wheel zoom in
    const wheelEvent = new WheelEvent('wheel', { deltaY: -300, bubbles: true, cancelable: true });
    img.dispatchEvent(wheelEvent);
    expect(wheelEvent.defaultPrevented).toBe(true);
    expect(img.getAttribute('data-mui-lightbox-zoomed')).toBe('true');
    expect(img.style.transform).toContain('scale(');
    expect(resetBtn.disabled).toBe(false);

    // Drag to pan while zoomed (use MouseEvent fallback if PointerEvent unavailable in jsdom)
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
    img.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true }));
    expect(bar.querySelector('.mui-ml-zoom')?.textContent).toBe('200%');
    img.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true }));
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

    // Leaving /messenger_media cleans up toolbar & attributes
    window.history.pushState({}, '', '/messages/t/123/');
    ctrl.sync();
    expect(document.getElementById(MEDIA_CONTROLS_ID)).toBeNull();
    expect(img.getAttribute('data-mui-lightbox-img')).toBeNull();

    ctrl.destroy();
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

describe('settings & CSS for reading width, chat font size, and media lightbox', () => {
  it('normalizes chatFontSize to 90..125 in steps of 5 and validates readingWidth', async () => {
    expect((await saveSettings({ chatFontSize: 113 })).chatFontSize).toBe(115);
    expect((await saveSettings({ chatFontSize: 50 })).chatFontSize).toBe(90);
    expect((await saveSettings({ chatFontSize: 200 })).chatFontSize).toBe(125);
    expect((await saveSettings({ readingWidth: 'comfortable' })).readingWidth).toBe('comfortable');
    expect((await saveSettings({ readingWidth: 'compact' })).readingWidth).toBe('compact');
    expect((await saveSettings({ readingWidth: 'invalid' as 'full' })).readingWidth).toBe('full');
  });

  it('includes CSS rules for chat font scaling, centered reading widths, and lightbox toolbar', () => {
    expect(POLISH_STYLES).toContain('html[data-mui-plus="on"][data-mui-font-scaled="on"]');
    expect(POLISH_STYLES).toContain('--mui-chat-font-scale');
    expect(POLISH_STYLES).toContain('html[data-mui-plus="on"][data-mui-reading-width="comfortable"]');
    expect(POLISH_STYLES).toContain('--mui-reading-max-w: 900px;');
    expect(POLISH_STYLES).toContain('--mui-reading-max-w: 760px;');
    expect(POLISH_STYLES).toContain('#mui-media-controls');
  });
});
