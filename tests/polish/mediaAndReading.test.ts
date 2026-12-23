// SPDX-FileCopyrightText: 2026 Judas Desloria
// SPDX-License-Identifier: MIT

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  createMediaLightboxController,
  findNativeMediaViewerImage,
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

describe("polish/mediaLightboxController (zoom and rotate on Facebook's own photo viewer)", () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    Object.defineProperty(document.documentElement, 'clientWidth', {
      value: 1280,
      configurable: true,
    });
    Object.defineProperty(document.documentElement, 'clientHeight', {
      value: 800,
      configurable: true,
    });
    window.history.replaceState({}, '', '/messages/e2ee/t/26094117383520209/');
  });

  afterEach(() => {
    document.getElementById(MEDIA_CONTROLS_ID)?.remove();
    document.documentElement.removeAttribute('data-mui-topbar');
    window.history.replaceState({}, '', '/');
  });

  it('attaches minimal right-edge zoom/rotate rail on native /messenger_media page (group full-res viewer) without picking blurred backdrops', () => {
    window.history.replaceState({}, '', '/messenger_media/?attachment_id=501');
    document.body.innerHTML = `
      <div role="dialog" id="fb-media-stage">
        <img id="blurred-bg" style="filter: blur(24px); object-fit: cover;" src="https://example.com/full.jpg" />
        <img id="filmstrip-thumb" src="https://example.com/thumb.jpg" />
        <img id="full-res-photo" data-visualcompletion="media-vc-image" src="https://example.com/full.jpg" />
      </div>
    `;

    const blurred = document.getElementById('blurred-bg')!;
    const thumb = document.getElementById('filmstrip-thumb')!;
    const fullImg = document.getElementById('full-res-photo') as HTMLImageElement;
    mockRect(blurred, { left: 0, top: 0, width: 1280, height: 800 });
    mockRect(thumb, { left: 300, top: 720, width: 64, height: 64 });
    mockRect(fullImg, { left: 260, top: 80, width: 760, height: 540 });

    const ctrl = createMediaLightboxController(document, { isEnabled: () => true });
    ctrl.start();

    expect(findNativeMediaViewerImage(document)).toBe(fullImg);

    const rail = document.getElementById(MEDIA_CONTROLS_ID)!;
    expect(rail).not.toBeNull();
    expect(rail.getAttribute('aria-orientation')).toBe('vertical');
    expect(rail.querySelector('[aria-label="Rotate 90 degrees"]')).not.toBeNull();
    expect(rail.querySelector('[aria-label="Reset image view"]')).toBeNull();

    rail.querySelector<HTMLButtonElement>('[aria-label="Zoom in"]')!.click();
    rail.querySelector<HTMLButtonElement>('[aria-label="Rotate 90 degrees"]')!.click();
    expect(rail.querySelector('.mui-ml-zoom')?.textContent).toBe('140%');
    expect(fullImg.style.transform).toContain('rotate(90deg)');

    // Switching attachment resets zoom & rotation cleanly
    window.history.pushState({}, '', '/messenger_media/?attachment_id=502');
    window.dispatchEvent(new CustomEvent(ROUTE_BRIDGE_EVENT));
    expect(rail.querySelector('.mui-ml-zoom')?.textContent).toBe('100%');
    expect(fullImg.style.transform).toBe('');

    // Leaving /messenger_media cleans up rail & attributes
    window.history.pushState({}, '', '/messages/t/999/');
    ctrl.sync();
    expect(document.getElementById(MEDIA_CONTROLS_ID)).toBeNull();
    expect(fullImg.getAttribute('data-mui-lightbox-img')).toBeNull();

    ctrl.destroy();
  });

  it('automatically retries and attaches right rail on /messenger_media when full-res photo mounts asynchronously or fades in from opacity: 0', () => {
    vi.useFakeTimers();
    try {
      window.history.replaceState({}, '', '/messenger_media/?attachment_id=900');
      document.body.innerHTML = `<div role="dialog" id="fb-media-stage"></div>`;

      const ctrl = createMediaLightboxController(document, { isEnabled: () => true });
      ctrl.start();
      expect(document.getElementById(MEDIA_CONTROLS_ID)).toBeNull();

      // Photo mounts 100ms later still fading in (opacity: 0) with media-vc-image
      const img = document.createElement('img');
      img.setAttribute('data-visualcompletion', 'media-vc-image');
      img.style.opacity = '0';
      img.src = 'https://example.com/async-full.jpg';
      mockRect(img, { left: 240, top: 80, width: 800, height: 540 });
      document.getElementById('fb-media-stage')!.appendChild(img);

      vi.advanceTimersByTime(150);
      expect(document.getElementById(MEDIA_CONTROLS_ID)).not.toBeNull();
      expect(img.getAttribute('data-mui-lightbox-img')).toBe('true');

      ctrl.destroy();
    } finally {
      vi.useRealTimers();
    }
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
    expect(
      document.getElementById('media-main')?.getAttribute('data-mui-fb-workspace-top'),
    ).toBeNull();

    window.history.replaceState({}, '', '/messages/t/1/');
    topCtrl.sync();
    expect(document.documentElement.getAttribute('data-mui-topbar')).toBe('hidden');

    topCtrl.destroy();
  });

  it('picks foreground /messenger_media dialog photo even without data-visualcompletion while rejecting negative-bleed blurred backdrops and hidden Home images', () => {
    window.history.replaceState({}, '', '/messenger_media/?attachment_id=1550200656941671');
    document.body.innerHTML = `
      <div hidden id="stale-home">
        <img id="hidden-home-img" width="1200" height="800" src="https://example.com/hidden-home.jpg" />
      </div>
      <img id="bleed-backdrop" alt="" src="https://example.com/full.jpg" />
      <div role="dialog" aria-label="Media viewer">
        <img id="dialog-photo" alt="No description available." style="opacity: 0;" src="https://example.com/full.jpg" />
      </div>
    `;

    mockRect(document.body, { left: 0, top: 0, width: 1280, height: 800 });
    mockRect(document.getElementById('bleed-backdrop')!, {
      left: -40,
      top: -42,
      width: 1360,
      height: 884,
    });
    const dialogPhoto = document.getElementById('dialog-photo') as HTMLImageElement;
    mockRect(dialogPhoto, { left: 320, top: 70, width: 642, height: 642 });

    expect(findNativeMediaViewerImage(document)).toBe(dialogPhoto);
  });

  it('does NOT reset zoom/pan on /messenger_media when the zoomed photo overflows past all viewport edges during sync()', () => {
    window.history.replaceState({}, '', '/messenger_media/?attachment_id=888');
    document.body.innerHTML = `
      <div role="dialog" aria-label="Media viewer">
        <img id="zoomable-photo" alt="No description available." src="https://example.com/photo.jpg" />
      </div>
    `;
    const photo = document.getElementById('zoomable-photo') as HTMLImageElement;
    mockRect(photo, { left: 260, top: 80, width: 760, height: 540 });

    const ctrl = createMediaLightboxController(document, { isEnabled: () => true });
    ctrl.start();

    const rail = document.getElementById(MEDIA_CONTROLS_ID)!;
    const zoomInBtn = rail.querySelector<HTMLButtonElement>('[aria-label="Zoom in"]')!;
    zoomInBtn.click();
    zoomInBtn.click();
    zoomInBtn.click();
    expect(rail.querySelector('.mui-ml-zoom')?.textContent).toBe('220%');

    // Simulate zoomed bounding box overflowing past all 4 edges of the 1280x800 viewport
    mockRect(photo, { left: -196, top: -194, width: 1672, height: 1188 });

    // A MutationObserver-triggered sync() must keep the zoomed image and NEVER reset zoom!
    ctrl.sync();
    expect(findNativeMediaViewerImage(document)).toBe(photo);
    expect(rail.querySelector('.mui-ml-zoom')?.textContent).toBe('220%');
    expect(photo.style.transform).toContain('scale(2.2)');

    ctrl.destroy();
  });

  it('zooms toward the cursor position on /messenger_media (wheel & double-click) using the actual image center origin', () => {
    window.history.replaceState({}, '', '/messenger_media/?attachment_id=999');
    document.body.innerHTML = `
      <div role="dialog" aria-label="Media viewer">
        <img id="native-focal-photo" alt="No description available." src="https://example.com/photo.jpg" />
      </div>
    `;
    const photo = document.getElementById('native-focal-photo') as HTMLImageElement;
    // Image sits slightly above viewport center (originX = 640, originY = 340, not 400)
    mockRect(photo, { left: 300, top: 60, width: 680, height: 560 });

    const ctrl = createMediaLightboxController(document, { isEnabled: () => true });
    ctrl.start();

    // Double-click at (840, 200) -> dx = +200, dy = -140 from true image center (640, 340).
    // At 2x zoom, pan must become (-200, +140) so pixel under (840, 200) stays pinned under cursor!
    photo.dispatchEvent(
      new MouseEvent('dblclick', { clientX: 840, clientY: 200, bubbles: true, cancelable: true }),
    );
    expect(photo.style.transform).toContain('translate3d(-200px, 140px, 0) scale(2)');

    // Double-click again -> resets back to 100% centered
    photo.dispatchEvent(
      new MouseEvent('dblclick', { clientX: 840, clientY: 200, bubbles: true, cancelable: true }),
    );
    expect(photo.style.transform).toBe('');

    // Wheel zoom at top-left quadrant (440, 200) -> dx = -200, dy = -140 -> shifts pan (+x, +y) toward cursor
    photo.dispatchEvent(
      new WheelEvent('wheel', {
        deltaY: -500,
        clientX: 440,
        clientY: 200,
        bubbles: true,
        cancelable: true,
      }),
    );
    // scale = 1 * (1 - (-500)*0.0018) = 1.9 => panX = -200 - (-200)*1.9 = +180, panY = -140 - (-140)*1.9 = +126
    expect(photo.style.transform).toContain('translate3d(180px, 126px, 0) scale(1.9)');

    ctrl.destroy();
  });

  it('does not touch the rail DOM on repeated sync() when the zoom level is unchanged', () => {
    window.history.replaceState({}, '', '/messenger_media/?attachment_id=77');
    document.body.innerHTML = `
      <div role="dialog"><img id="full" data-visualcompletion="media-vc-image" src="https://example.com/full.jpg" /></div>
    `;
    mockRect(document.getElementById('full')!, { left: 260, top: 80, width: 760, height: 540 });

    const ctrl = createMediaLightboxController(document, { isEnabled: () => true });
    ctrl.start();
    expect(document.getElementById(MEDIA_CONTROLS_ID)).not.toBeNull();

    const observer = new MutationObserver(() => undefined);
    observer.observe(document.body, { childList: true, subtree: true });
    ctrl.sync();
    ctrl.sync();
    expect(observer.takeRecords()).toHaveLength(0);

    observer.disconnect();
    ctrl.destroy();
  });

  describe("Messenger's own viewer in a conversation (no address of its own, no dialog role)", () => {
    const VIEWER = `
      <div id="top" role="banner"><div role="navigation" aria-label="Facebook"></div></div>
      <div id="list" role="navigation" aria-label="Chats"><img id="avatar" src="https://example.com/a.jpg" /></div>
      <div id="main" role="main">
        <div role="button"><img id="chat-photo" src="blob:https://www.facebook.com/chat" /></div>
      </div>
      <div aria-hidden="true"><div id="overlay">
        <div id="stage"><img id="photo" src="blob:https://www.facebook.com/full" /></div>
        <button aria-label="View photo 1 of 2"><img id="thumb1" src="data:image/jpeg;base64,AA" /></button>
        <button aria-label="View photo 2 of 2"><img id="thumb2" src="data:image/jpeg;base64,AA" /></button>
      </div></div>`;

    const layOut = (): void => {
      const rects: Record<string, Partial<DOMRect>> = {
        main: { left: 360, top: 56, width: 920, height: 744 },
        avatar: { left: 20, top: 100, width: 56, height: 56 },
        'chat-photo': { left: 400, top: 300, width: 135, height: 180 },
        overlay: { left: 0, top: 0, width: 1280, height: 800 },
        stage: { left: 380, top: 11, width: 519, height: 692 },
        photo: { left: 380, top: 11, width: 519, height: 692 },
        thumb1: { left: 463, top: 721, width: 36, height: 36 },
        thumb2: { left: 511, top: 721, width: 36, height: 36 },
      };
      for (const [id, rect] of Object.entries(rects)) {
        const el = document.getElementById(id);
        if (el) mockRect(el, rect);
      }
    };

    it('finds the big photo in the overlay and not the photos of the chat or the thumbnails under it', () => {
      document.body.innerHTML = VIEWER;
      layOut();
      expect(findNativeMediaViewerImage(document)).toBe(document.getElementById('photo'));
    });

    it('still finds the photo when the chat has a video on screen behind the viewer', () => {
      document.body.innerHTML = VIEWER.replace(
        '<img id="chat-photo"',
        '<video id="chat-video"></video><img id="chat-photo"',
      );
      layOut();
      mockRect(document.getElementById('chat-video')!, {
        left: 400,
        top: 200,
        width: 300,
        height: 170,
      });
      expect(findNativeMediaViewerImage(document)).toBe(document.getElementById('photo'));
    });

    it('puts no rail on the viewer while it is playing a video', () => {
      document.body.innerHTML = VIEWER.replace(
        '<div id="stage">',
        '<div id="stage"><video id="viewer-video"></video>',
      );
      layOut();
      mockRect(document.getElementById('viewer-video')!, {
        left: 380,
        top: 11,
        width: 519,
        height: 692,
      });
      expect(findNativeMediaViewerImage(document)).toBeNull();
    });

    it('finds nothing while only the chat is on screen (no overlay)', () => {
      document.body.innerHTML = VIEWER;
      layOut();
      document.getElementById('overlay')!.remove();
      expect(findNativeMediaViewerImage(document)).toBeNull();
    });

    it('does not take a big photo that is in a small pop-up for the viewer', () => {
      document.body.innerHTML = VIEWER;
      layOut();
      mockRect(document.getElementById('overlay')!, {
        left: 700,
        top: 300,
        width: 300,
        height: 300,
      });
      expect(findNativeMediaViewerImage(document)).toBeNull();
    });

    it('does not look for it on a page that is not Messenger, such as a post with photos', () => {
      window.history.replaceState({}, '', '/groups/1/posts/2/');
      document.body.innerHTML = VIEWER;
      layOut();
      expect(findNativeMediaViewerImage(document)).toBeNull();
      const ctrl = createMediaLightboxController(document, { isEnabled: () => true });
      ctrl.start();
      expect(document.getElementById(MEDIA_CONTROLS_ID)).toBeNull();
      ctrl.destroy();
    });

    it('adds the zoom and rotate rail when the viewer opens, and takes it away when it closes', () => {
      document.body.innerHTML = VIEWER.replace(/<div aria-hidden="true">[\s\S]*$/, '');
      layOut();
      const ctrl = createMediaLightboxController(document, { isEnabled: () => true });
      ctrl.start();
      expect(document.getElementById(MEDIA_CONTROLS_ID)).toBeNull();

      document.body.insertAdjacentHTML(
        'beforeend',
        VIEWER.slice(VIEWER.indexOf('<div aria-hidden="true">')),
      );
      layOut();
      ctrl.sync();
      expect(document.getElementById(MEDIA_CONTROLS_ID)).not.toBeNull();
      expect(document.getElementById('photo')!.getAttribute('data-mui-lightbox-img')).toBe('true');

      document.getElementById('overlay')!.parentElement!.remove();
      ctrl.sync();
      expect(document.getElementById(MEDIA_CONTROLS_ID)).toBeNull();
      ctrl.destroy();
    });

    it('zooms and rotates the viewer photo, and starts again at 100% on the next photo', () => {
      document.body.innerHTML = VIEWER;
      layOut();
      const ctrl = createMediaLightboxController(document, { isEnabled: () => true });
      ctrl.start();
      const photo = document.getElementById('photo') as HTMLImageElement;
      const rail = document.getElementById(MEDIA_CONTROLS_ID)!;

      rail.querySelector<HTMLButtonElement>('[aria-label="Zoom in"]')!.click();
      rail.querySelector<HTMLButtonElement>('[aria-label="Rotate 90 degrees"]')!.click();
      expect(photo.style.transform).toContain('scale(1.4)');
      expect(photo.style.transform).toContain('rotate(90deg)');
      expect(rail.querySelector('.mui-ml-zoom')?.textContent).toBe('140%');

      // Messenger shows the next photo in the same element
      photo.src = 'blob:https://www.facebook.com/second';
      ctrl.sync();
      expect(photo.style.transform).toBe('');
      expect(rail.querySelector('.mui-ml-zoom')?.textContent).toBe('100%');
      ctrl.destroy();
      expect(photo.hasAttribute('data-mui-lightbox-img')).toBe(false);
    });

    it('wheel-zooms the viewer photo, and leaves the wheel alone elsewhere', () => {
      document.body.innerHTML = VIEWER;
      layOut();
      const ctrl = createMediaLightboxController(document, { isEnabled: () => true });
      ctrl.start();
      const photo = document.getElementById('photo') as HTMLImageElement;
      const onPhoto = new WheelEvent('wheel', {
        deltaY: -300,
        clientX: 640,
        clientY: 350,
        bubbles: true,
        cancelable: true,
      });
      photo.dispatchEvent(onPhoto);
      expect(onPhoto.defaultPrevented).toBe(true);
      expect(photo.getAttribute('data-mui-lightbox-zoomed')).toBe('true');

      const onChat = new WheelEvent('wheel', {
        deltaY: -300,
        clientX: 450,
        clientY: 380,
        bubbles: true,
        cancelable: true,
      });
      document.getElementById('chat-photo')!.dispatchEvent(onChat);
      expect(onChat.defaultPrevented).toBe(false);
      ctrl.destroy();
    });

    it('does nothing at all when the photo viewer setting is off', () => {
      document.body.innerHTML = VIEWER;
      layOut();
      const ctrl = createMediaLightboxController(document, { isEnabled: () => false });
      ctrl.start();
      expect(document.getElementById(MEDIA_CONTROLS_ID)).toBeNull();
      ctrl.destroy();
    });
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

    const enterEvt = new KeyboardEvent('keydown', {
      key: 'Enter',
      bubbles: true,
      cancelable: true,
    });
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
      new KeyboardEvent('keydown', {
        key: 'Enter',
        ctrlKey: true,
        bubbles: true,
        cancelable: true,
      }),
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

  it('keeps plain Enter as a newline when the only listbox sits inside a hidden container', () => {
    const composer = document.getElementById('chat-composer')!;
    const ctrl = createEnterSwapController(document, { isEnabled: () => true });
    ctrl.start();

    const wrapper = document.createElement('div');
    wrapper.style.display = 'none';
    wrapper.innerHTML = '<div role="listbox"></div>';
    document.body.appendChild(wrapper);

    const plainEnterReachedMessenger = vi.fn();
    composer.addEventListener('keydown', (e) => {
      if (!e.shiftKey) plainEnterReachedMessenger();
    });
    composer.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }),
    );
    expect(plainEnterReachedMessenger).not.toHaveBeenCalled();

    ctrl.destroy();
  });
});

describe('settings & CSS for reading width and the photo viewer rail', () => {
  it('validates readingWidth modes cleanly', async () => {
    expect((await saveSettings({ readingWidth: 'comfortable' })).readingWidth).toBe('comfortable');
    expect((await saveSettings({ readingWidth: 'compact' })).readingWidth).toBe('compact');
    expect((await saveSettings({ readingWidth: 'invalid' as 'full' })).readingWidth).toBe('full');
  });

  it('includes centered reading widths, the vertical right-side rail, and excludes removed font scaling', () => {
    expect(POLISH_STYLES).not.toContain('data-mui-font-scaled');
    expect(POLISH_STYLES).toContain(
      'html[data-mui-plus="on"][data-mui-reading-width="comfortable"]',
    );
    expect(POLISH_STYLES).toContain('--mui-reading-max-w: 720px;');
    expect(POLISH_STYLES).toContain('--mui-reading-max-w: 580px;');
    expect(POLISH_STYLES).toContain('[data-mui-msg-stream="true"] > div');
    expect(POLISH_STYLES).not.toContain('#mui-lightbox-modal');
    expect(POLISH_STYLES).toContain('#mui-media-controls');
    expect(POLISH_STYLES).toContain('flex-direction: column;');
    expect(POLISH_STYLES).toContain('right: 18px;');
  });

  it('turns off the rail animation and the inline zoom transition when More animation is off', () => {
    const prefix = 'html[data-mui-plus="on"][data-mui-more-anim="off"]';
    const start = POLISH_STYLES.indexOf(`${prefix} [data-mui-lightbox-img="true"]`);
    expect(start).toBeGreaterThan(-1);
    const block = POLISH_STYLES.slice(start);
    // The photo gets its transform transition inline, so it must be overridden too.
    expect(block).toContain(`${prefix} #mui-media-controls .mui-ml-btn`);
    expect(block).toMatch(/animation: none !important;/);
    expect(block).toMatch(/transition: none !important;/);
  });
});
