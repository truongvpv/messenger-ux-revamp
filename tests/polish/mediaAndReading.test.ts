import { Blob as NodeBlob } from 'node:buffer';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  collectThreadChatPhotos,
  createMediaLightboxController,
  findNativeMediaViewerImage,
  isChatPhotoImage,
  LIGHTBOX_MODAL_ID,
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

/** jsdom's Blob has no arrayBuffer(), so photos are Node Blobs. Opens an inbox photo, clicks Download and returns the file name the browser is asked to save. */
async function downloadedName(readPhoto: () => Promise<unknown>): Promise<string> {
  document.body.innerHTML = `
    <div id="main" role="main"><div role="grid"><div role="row">
      <div role="button"><img id="photo" src="blob:https://www.facebook.com/photo" /></div>
    </div></div></div>
  `;
  mockRect(document.getElementById('main')!, { left: 100, top: 56, width: 900, height: 744 });
  const photo = document.getElementById('photo')!;
  mockRect(photo, { left: 200, top: 300, width: 280, height: 210 });
  vi.stubGlobal('fetch', async () => ({ blob: readPhoto }));

  const names: string[] = [];
  const onClick = (e: Event): void => {
    if (e.target instanceof HTMLAnchorElement && e.target.download) {
      e.preventDefault();
      names.push(e.target.download);
    }
  };
  document.addEventListener('click', onClick);
  const ctrl = createMediaLightboxController(document, { isEnabled: () => true });
  ctrl.start();
  try {
    photo.dispatchEvent(new MouseEvent('click', { button: 0, bubbles: true, cancelable: true }));
    document.querySelector<HTMLButtonElement>('[aria-label^="Download"]')!.click();
    await vi.waitFor(() => expect(names).toHaveLength(1));
    return names[0];
  } finally {
    ctrl.destroy();
    document.removeEventListener('click', onClick);
    vi.unstubAllGlobals();
  }
}

describe('polish/mediaLightboxController (hybrid: standalone for inbox, native rail for group /messenger_media)', () => {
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
    document.getElementById(LIGHTBOX_MODAL_ID)?.remove();
    document.getElementById(MEDIA_CONTROLS_ID)?.remove();
    document.documentElement.removeAttribute('data-mui-topbar');
    window.history.replaceState({}, '', '/');
  });

  it('uses standalone custom lightbox ONLY for inbox/E2EE photos and leaves /messenger_media preview links untouched for full-res group viewing', () => {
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
            <a id="group-preview-link" href="/messenger_media/?attachment_id=1">
              <img id="group-preview-img" src="https://example.com/preview-thumb.jpg" />
            </a>
            <div id="inbox-btn-1" role="button">
              <img id="inbox-photo-1" src="blob:https://www.facebook.com/e2ee-photo-1" />
            </div>
            <div id="inbox-btn-2" role="button">
              <img id="inbox-photo-2" src="blob:https://www.facebook.com/e2ee-photo-2" />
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
    mockRect(document.getElementById('chat-theme-bg')!, {
      left: 100,
      top: 56,
      width: 900,
      height: 744,
    });
    mockRect(document.getElementById('small-avatar')!, {
      left: 120,
      top: 200,
      width: 28,
      height: 28,
    });
    mockRect(document.getElementById('emoji-img')!, {
      left: 200,
      top: 200,
      width: 120,
      height: 120,
    });
    mockRect(document.getElementById('ext-thumb')!, {
      left: 200,
      top: 240,
      width: 260,
      height: 150,
    });
    mockRect(document.getElementById('vid-poster')!, {
      left: 200,
      top: 280,
      width: 260,
      height: 180,
    });
    mockRect(document.getElementById('group-preview-img')!, {
      left: 200,
      top: 300,
      width: 280,
      height: 210,
    });
    mockRect(document.getElementById('inbox-photo-1')!, {
      left: 200,
      top: 520,
      width: 300,
      height: 220,
    });
    mockRect(document.getElementById('inbox-photo-2')!, {
      left: 200,
      top: 760,
      width: 300,
      height: 220,
    });
    mockRect(document.getElementById('rs-photo')!, {
      left: 1020,
      top: 100,
      width: 140,
      height: 140,
    });

    expect(
      isChatPhotoImage(document.getElementById('chat-theme-bg') as HTMLImageElement, main),
    ).toBe(false);
    expect(
      isChatPhotoImage(document.getElementById('small-avatar') as HTMLImageElement, main),
    ).toBe(false);
    expect(isChatPhotoImage(document.getElementById('emoji-img') as HTMLImageElement, main)).toBe(
      false,
    );
    expect(isChatPhotoImage(document.getElementById('ext-thumb') as HTMLImageElement, main)).toBe(
      false,
    );
    expect(isChatPhotoImage(document.getElementById('vid-poster') as HTMLImageElement, main)).toBe(
      false,
    );
    expect(isChatPhotoImage(document.getElementById('rs-photo') as HTMLImageElement, main)).toBe(
      false,
    );
    // Group chat preview linking to /messenger_media MUST NOT be intercepted by standalone lightbox!
    expect(
      isChatPhotoImage(document.getElementById('group-preview-img') as HTMLImageElement, main),
    ).toBe(false);

    // Inbox / E2EE full photos ARE handled by standalone custom lightbox
    expect(
      isChatPhotoImage(document.getElementById('inbox-photo-1') as HTMLImageElement, main),
    ).toBe(true);
    expect(
      isChatPhotoImage(document.getElementById('inbox-photo-2') as HTMLImageElement, main),
    ).toBe(true);

    const entries = collectThreadChatPhotos(document);
    expect(entries.map((e) => e.src)).toEqual([
      'blob:https://www.facebook.com/e2ee-photo-1',
      'blob:https://www.facebook.com/e2ee-photo-2',
    ]);
  });

  it('intercepts inbox left-click for standalone modal with minimal right rail, while passing group /messenger_media clicks straight to Facebook', () => {
    document.body.innerHTML = `
      <div id="main" role="main">
        <div role="grid">
          <div role="row">
            <a id="group-link" href="/messenger_media/?attachment_id=777">
              <img id="group-thumb" src="https://example.com/group-thumb.jpg" />
            </a>
            <div id="trigger-1" role="button">
              <img id="photo-1" src="blob:https://www.facebook.com/photo1" />
            </div>
            <div id="trigger-2" role="button">
              <img id="photo-2" src="blob:https://www.facebook.com/photo2" />
            </div>
          </div>
        </div>
      </div>
    `;

    const main = document.getElementById('main')!;
    const groupLink = document.getElementById('group-link')!;
    const groupThumb = document.getElementById('group-thumb') as HTMLImageElement;
    const trigger1 = document.getElementById('trigger-1')!;
    const photo1 = document.getElementById('photo-1') as HTMLImageElement;
    const photo2 = document.getElementById('photo-2') as HTMLImageElement;

    mockRect(main, { left: 100, top: 56, width: 900, height: 744 });
    mockRect(groupThumb, { left: 200, top: 100, width: 280, height: 180 });
    mockRect(photo1, { left: 200, top: 300, width: 280, height: 210 });
    mockRect(photo2, { left: 200, top: 540, width: 280, height: 210 });

    const groupNavSpy = vi.fn((e: Event) => e.preventDefault());
    groupLink.addEventListener('click', groupNavSpy);
    const nativeInboxSpy = vi.fn((e: Event) => e.preventDefault());
    trigger1.addEventListener('click', nativeInboxSpy);

    const ctrl = createMediaLightboxController(document, { isEnabled: () => true });
    ctrl.start();

    // Group chat preview link -> passes straight through to Facebook's /messenger_media full-res page!
    groupThumb.dispatchEvent(
      new MouseEvent('click', { button: 0, bubbles: true, cancelable: true }),
    );
    expect(groupNavSpy).toHaveBeenCalledTimes(1);
    expect(document.getElementById(LIGHTBOX_MODAL_ID)).toBeNull();

    // Shift+Click on inbox photo -> bypasses standalone lightbox
    photo1.dispatchEvent(
      new MouseEvent('click', { button: 0, shiftKey: true, bubbles: true, cancelable: true }),
    );
    expect(nativeInboxSpy).toHaveBeenCalledTimes(1);
    expect(document.getElementById(LIGHTBOX_MODAL_ID)).toBeNull();

    // Normal left-click on inbox photo -> opens standalone modal
    photo1.dispatchEvent(new MouseEvent('click', { button: 0, bubbles: true, cancelable: true }));
    expect(nativeInboxSpy).toHaveBeenCalledTimes(1);

    const modal = document.getElementById(LIGHTBOX_MODAL_ID)!;
    expect(modal).not.toBeNull();
    const img = modal.querySelector<HTMLImageElement>('.mui-lb-img')!;
    expect(img.src).toBe('blob:https://www.facebook.com/photo1');
    expect(modal.querySelector('.mui-lb-counter')?.textContent).toBe('1 / 2');

    const rail = document.getElementById(MEDIA_CONTROLS_ID)!;
    expect(rail.getAttribute('aria-orientation')).toBe('vertical');
    expect(rail.querySelector('.mui-ml-zoom')?.textContent).toBe('100%');
    expect(rail.querySelector('[aria-label="Rotate left 90 degrees"]')).toBeNull();
    expect(rail.querySelector('[aria-label="Reset image view"]')).toBeNull();
    expect(rail.querySelector('[aria-label="Rotate 90 degrees"]')).not.toBeNull();

    // Wheel zoom + drag pan + R rotate + 0 reset
    const stage = modal.querySelector<HTMLElement>('.mui-lb-stage')!;
    stage.dispatchEvent(
      new WheelEvent('wheel', {
        deltaY: -300,
        clientX: 640,
        clientY: 400,
        bubbles: true,
        cancelable: true,
      }),
    );
    expect(img.getAttribute('data-zoomed')).toBe('true');

    const PointerCtor = typeof PointerEvent !== 'undefined' ? PointerEvent : MouseEvent;
    img.dispatchEvent(
      new PointerCtor('pointerdown', { button: 0, clientX: 500, clientY: 400, bubbles: true }),
    );
    window.dispatchEvent(
      new PointerCtor('pointermove', { clientX: 560, clientY: 440, bubbles: true }),
    );
    expect(img.style.transform).toContain('translate3d(60px, 40px, 0)');
    window.dispatchEvent(new PointerCtor('pointerup', { bubbles: true }));

    document.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'r', bubbles: true, cancelable: true }),
    );
    expect(img.style.transform).toContain('rotate(90deg)');
    document.dispatchEvent(
      new KeyboardEvent('keydown', { key: '0', bubbles: true, cancelable: true }),
    );
    expect(rail.querySelector('.mui-ml-zoom')?.textContent).toBe('100%');

    // ArrowRight -> second inbox photo
    document.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }),
    );
    expect(img.src).toBe('blob:https://www.facebook.com/photo2');

    // ArrowLeft + Open in Facebook viewer button
    document.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true, cancelable: true }),
    );
    modal.querySelector<HTMLButtonElement>('[aria-label="Open in Facebook viewer"]')!.click();
    expect(document.getElementById(LIGHTBOX_MODAL_ID)).toBeNull();
    expect(nativeInboxSpy).toHaveBeenCalledTimes(2);

    // Reopen and close via Escape
    photo1.dispatchEvent(new MouseEvent('click', { button: 0, bubbles: true, cancelable: true }));
    expect(document.getElementById(LIGHTBOX_MODAL_ID)).not.toBeNull();
    document.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
    );
    expect(document.getElementById(LIGHTBOX_MODAL_ID)).toBeNull();

    ctrl.destroy();
  });

  describe('carousel', () => {
    const open = (count: number, startAt = 0) => {
      const photoHtml = Array.from(
        { length: count },
        (_, i) =>
          `<div id="trigger-${i}" role="button"><img id="photo-${i}" src="blob:https://www.facebook.com/p${i}" /></div>`,
      ).join('');
      document.body.innerHTML = `<div id="main" role="main"><div role="grid"><div role="row">${photoHtml}</div></div></div>`;
      mockRect(document.getElementById('main')!, { left: 100, top: 56, width: 900, height: 744 });
      for (let i = 0; i < count; i += 1) {
        mockRect(document.getElementById(`photo-${i}`)!, {
          left: 200,
          top: 100 + i * 230,
          width: 280,
          height: 210,
        });
      }
      const ctrl = createMediaLightboxController(document, { isEnabled: () => true });
      ctrl.start();
      document
        .getElementById(`photo-${startAt}`)!
        .dispatchEvent(new MouseEvent('click', { button: 0, bubbles: true, cancelable: true }));
      const modal = document.getElementById(LIGHTBOX_MODAL_ID)!;
      return { ctrl, modal, img: modal.querySelector<HTMLImageElement>('.mui-lb-img')! };
    };
    const Pointer = typeof PointerEvent !== 'undefined' ? PointerEvent : MouseEvent;
    const swipe = (modal: HTMLElement, from: number, to: number) => {
      modal
        .querySelector('.mui-lb-stage')!
        .dispatchEvent(new Pointer('pointerdown', { button: 0, clientX: from, bubbles: true }));
      window.dispatchEvent(new Pointer('pointermove', { clientX: to, bubbles: true }));
      window.dispatchEvent(new Pointer('pointerup', { bubbles: true }));
    };

    it('shows a strip of every photo, marks the open one and jumps to a photo on click', () => {
      const { ctrl, modal, img } = open(4, 1);
      const thumbs = modal.querySelectorAll<HTMLButtonElement>('.mui-lb-strip .mui-lb-thumb');
      expect(thumbs).toHaveLength(4);
      expect(modal.getAttribute('data-strip')).toBe('true');
      expect(thumbs[1]!.getAttribute('aria-current')).toBe('true');
      expect(thumbs[0]!.hasAttribute('aria-current')).toBe(false);

      thumbs[3]!.click();
      expect(img.src).toBe('blob:https://www.facebook.com/p3');
      expect(thumbs[3]!.getAttribute('aria-current')).toBe('true');
      expect(thumbs[1]!.hasAttribute('aria-current')).toBe(false);
      expect(modal.querySelector('.mui-lb-counter')?.textContent).toBe('4 / 4');
      ctrl.destroy();
    });

    it('has no strip for a single photo', () => {
      const { ctrl, modal } = open(1);
      expect(modal.querySelector('.mui-lb-strip')).toBeNull();
      expect(modal.hasAttribute('data-strip')).toBe(false);
      ctrl.destroy();
    });

    it('moves to the next photo on a swipe to the left and the previous one on a swipe to the right', () => {
      const { ctrl, modal, img } = open(3, 1);
      swipe(modal, 600, 480);
      expect(img.src).toBe('blob:https://www.facebook.com/p2');
      swipe(modal, 400, 540);
      expect(img.src).toBe('blob:https://www.facebook.com/p1');
      ctrl.destroy();
    });

    it('springs back on a short swipe, and at the first and the last photo', () => {
      const { ctrl, modal, img } = open(3, 0);
      swipe(modal, 600, 570);
      expect(img.src).toBe('blob:https://www.facebook.com/p0');
      expect(img.style.translate).toBe('');
      swipe(modal, 400, 600); // right at the first photo: nowhere to go
      expect(img.src).toBe('blob:https://www.facebook.com/p0');
      expect(img.style.translate).toBe('');
      ctrl.destroy();
    });

    it('does not swipe while zoomed in: the drag moves the photo instead', () => {
      const { ctrl, modal, img } = open(3, 1);
      modal
        .querySelector('.mui-lb-stage')!
        .dispatchEvent(
          new WheelEvent('wheel', { deltaY: -300, clientX: 640, clientY: 400, bubbles: true }),
        );
      expect(img.getAttribute('data-zoomed')).toBe('true');
      img.dispatchEvent(new Pointer('pointerdown', { button: 0, clientX: 600, bubbles: true }));
      window.dispatchEvent(new Pointer('pointermove', { clientX: 400, bubbles: true }));
      window.dispatchEvent(new Pointer('pointerup', { bubbles: true }));
      expect(img.src).toBe('blob:https://www.facebook.com/p1');
      ctrl.destroy();
    });

    it('moves one photo per trackpad swipe sideways, and ignores the tail of its inertia', () => {
      const { ctrl, modal, img } = open(4, 0);
      const stage = modal.querySelector('.mui-lb-stage')!;
      const wheel = (deltaX: number) =>
        stage.dispatchEvent(
          new WheelEvent('wheel', { deltaX, deltaY: 2, bubbles: true, cancelable: true }),
        );
      wheel(40);
      expect(img.src).toBe('blob:https://www.facebook.com/p0');
      wheel(40);
      expect(img.src).toBe('blob:https://www.facebook.com/p1');
      wheel(80);
      wheel(80);
      expect(img.src).toBe('blob:https://www.facebook.com/p1');
      ctrl.destroy();
    });

    it('lays out the strip with a radius that follows the strip around it', () => {
      expect(POLISH_STYLES).toContain('#mui-lightbox-modal .mui-lb-strip');
      expect(POLISH_STYLES).toContain(
        'calc(var(--mui-lb-strip-radius) - var(--mui-lb-strip-border) - var(--mui-lb-strip-pad))',
      );
    });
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
    expect(document.getElementById(LIGHTBOX_MODAL_ID)).toBeNull();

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

  it('opens standalone lightbox immediately on first click after Facebook Home -> Messenger SPA nav even when hidden Home [role="main"] persists first in DOM and an overlay div covers the photo', () => {
    window.history.replaceState({}, '', '/messages/e2ee/t/1350083663494209/');
    document.body.innerHTML = `
      <div hidden id="stale-home-route">
        <div role="main" id="home-main">
          <div role="grid">
            <div role="row">
              <div role="button"><img id="home-feed-photo" width="800" height="600" src="https://example.com/feed.jpg" /></div>
            </div>
          </div>
        </div>
      </div>
      <div id="messenger-route">
        <div role="main" id="messenger-main" aria-hidden="false">
          <div role="log">
            <article>
              <div data-scope="messages_table">
                <div id="e2ee-photo-btn" role="button" tabindex="-1">
                  <div>
                    <img id="e2ee-photo" alt="Open photo" width="3072" height="4096" src="data:image/jpeg;base64,/9j/4AAQ" />
                  </div>
                  <div id="e2ee-click-overlay"></div>
                </div>
              </div>
            </article>
          </div>
          <div role="textbox" contenteditable="true"></div>
        </div>
      </div>
    `;

    const messengerMain = document.getElementById('messenger-main')!;
    const e2eePhoto = document.getElementById('e2ee-photo') as HTMLImageElement;
    const clickOverlay = document.getElementById('e2ee-click-overlay')!;
    mockRect(messengerMain, { left: 300, top: 56, width: 500, height: 744 });
    mockRect(e2eePhoto, { left: 368, top: 380, width: 270, height: 360 });
    mockRect(clickOverlay, { left: 368, top: 380, width: 270, height: 360 });

    const nativeClickSpy = vi.fn((e: Event) => e.preventDefault());
    document.getElementById('e2ee-photo-btn')!.addEventListener('click', nativeClickSpy);

    const ctrl = createMediaLightboxController(document, { isEnabled: () => true });
    ctrl.start();

    // Clicking the absolute overlay div on the very first click must immediately open #mui-lightbox-modal
    clickOverlay.dispatchEvent(
      new MouseEvent('click', {
        button: 0,
        clientX: 500,
        clientY: 560,
        bubbles: true,
        cancelable: true,
      }),
    );
    expect(nativeClickSpy).not.toHaveBeenCalled();

    const modal = document.getElementById(LIGHTBOX_MODAL_ID);
    expect(modal).not.toBeNull();
    const modalImg = modal?.querySelector<HTMLImageElement>('.mui-lb-img');
    expect(modalImg?.src).toBe('data:image/jpeg;base64,/9j/4AAQ');
    // Must never leak hidden Home Feed images into the thread gallery
    expect(collectThreadChatPhotos(document).map((e) => e.img.id)).toEqual(['e2ee-photo']);

    ctrl.destroy();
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

  it.each([
    ['jpg', [0xff, 0xd8, 0xff, 0xe0]],
    ['png', [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]],
    ['gif', [0x47, 0x49, 0x46, 0x38, 0x39, 0x61]],
    ['webp', [0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]],
    ['avif', [0, 0, 0, 0x1c, 0x66, 0x74, 0x79, 0x70, 0x61, 0x76, 0x69, 0x66]],
  ])('names a downloaded photo .%s after its real bytes', async (ext, bytes) => {
    expect(await downloadedName(async () => new NodeBlob([new Uint8Array(bytes)]))).toMatch(
      new RegExp(`^messenger-photo-\\d+\\.${ext}$`),
    );
  });

  it('still downloads a blob photo when its bytes cannot be read', async () => {
    expect(
      await downloadedName(async () => {
        throw new TypeError('Failed to fetch');
      }),
    ).toMatch(/^messenger-photo-\d+\.png$/);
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

describe('settings & CSS for reading width and hybrid media lightbox', () => {
  it('validates readingWidth modes cleanly', async () => {
    expect((await saveSettings({ readingWidth: 'comfortable' })).readingWidth).toBe('comfortable');
    expect((await saveSettings({ readingWidth: 'compact' })).readingWidth).toBe('compact');
    expect((await saveSettings({ readingWidth: 'invalid' as 'full' })).readingWidth).toBe('full');
  });

  it('includes centered reading widths, standalone lightbox modal, vertical right-side rail, and excludes removed font scaling', () => {
    expect(POLISH_STYLES).not.toContain('data-mui-font-scaled');
    expect(POLISH_STYLES).toContain(
      'html[data-mui-plus="on"][data-mui-reading-width="comfortable"]',
    );
    expect(POLISH_STYLES).toContain('--mui-reading-max-w: 720px;');
    expect(POLISH_STYLES).toContain('--mui-reading-max-w: 580px;');
    expect(POLISH_STYLES).toContain('[data-mui-msg-stream="true"] > div');
    expect(POLISH_STYLES).toContain('#mui-lightbox-modal');
    expect(POLISH_STYLES).toContain('#mui-media-controls');
    expect(POLISH_STYLES).toContain('flex-direction: column;');
    expect(POLISH_STYLES).toContain('right: 18px;');
  });

  it('turns off every lightbox animation and the inline zoom transition when More animation is off', () => {
    const prefix = 'html[data-mui-plus="on"][data-mui-more-anim="off"]';
    const start = POLISH_STYLES.indexOf(`${prefix} #mui-lightbox-modal,`);
    expect(start).toBeGreaterThan(-1);
    const block = POLISH_STYLES.slice(start);
    expect(block).toContain(`${prefix} #mui-lightbox-modal .mui-lb-img`);
    expect(block).toMatch(/animation: none !important;/);
    // Native /messenger_media image gets its transform transition inline, so it must be overridden too.
    expect(block).toContain(`${prefix} [data-mui-lightbox-img="true"]`);
    expect(block).toMatch(/transition: none !important;/);
  });
});
