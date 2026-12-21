import { isMessagesRoute, isMessengerMediaRoute, ROUTE_BRIDGE_EVENT } from '../core/routeGuard';
import { findActiveMainContainer, isElementCssOrAttrHidden } from '../messenger/domDetector';

export interface MediaLightboxOptions {
  isEnabled: () => boolean;
}

export interface MediaLightboxController {
  start: () => void;
  sync: () => void;
  destroy: () => void;
}

export interface ChatPhotoEntry {
  img: HTMLImageElement;
  src: string;
  triggerEl: HTMLElement;
}

export const LIGHTBOX_MODAL_ID = 'mui-lightbox-modal';
export const MEDIA_CONTROLS_ID = 'mui-media-controls';

const MIN_SCALE = 1;
const MAX_SCALE = 5;
const NATIVE_MAX_SCALE = 4;
const ZOOM_STEP = 0.4;
const SWIPE_DISTANCE = 70;

// Vietnamese and English are verified; the rest are best-effort (see docs/LOCALES.md).
export const VIDEO_OR_STICKER_LABEL_RX =
  /(phát video|play video|\bvideo\b|\bgif\b|nhãn dán|sticker|biểu tượng cảm xúc|emoji|ảnh đại diện|profile picture|reproducir v[ií]deo|lire la vid[ée]o|video abspielen|reproduzir v[ií]deo|riproduci video|putar video|pegatina|autocollant|aufkleber|figurinha|adesivo|stiker|foto de perfil|photo de profil|profilbild|foto do perfil|foto del profilo|foto profil)/i;

function isElementVisible(el: HTMLElement): boolean {
  if (isElementCssOrAttrHidden(el)) return false;
  const style = window.getComputedStyle(el);
  return style.opacity !== '0';
}

function isNativeImageVisible(el: HTMLElement): boolean {
  if (isElementCssOrAttrHidden(el)) return false;
  const style = window.getComputedStyle(el);
  // Allow opacity 0 -> 1 fade-in for media-vc-image or images inside Facebook's "Media viewer" dialog
  if (
    style.opacity === '0' &&
    el.getAttribute('data-visualcompletion') !== 'media-vc-image' &&
    !el.closest('[role="dialog"]')
  ) {
    return false;
  }
  return true;
}

function isEditableElement(node: EventTarget | Element | null): boolean {
  if (!(node instanceof HTMLElement)) return false;
  const tag = node.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (node.isContentEditable || node.getAttribute('contenteditable') === 'true') return true;
  return Boolean(node.closest('[contenteditable="true"], [role="textbox"], [role="combobox"]'));
}

function hasBlurFilterInChain(el: HTMLElement, stopAt: HTMLElement | null): boolean {
  let curr: HTMLElement | null = el;
  for (let depth = 0; depth < 6 && curr; depth++) {
    const filter = window.getComputedStyle(curr).filter || curr.style.filter || '';
    if (/blur\(/i.test(filter)) return true;
    if (curr === stopAt || curr.tagName === 'BODY') break;
    curr = curr.parentElement;
  }
  return false;
}

function isFullViewportCoverBackdrop(
  img: HTMLImageElement,
  rect: DOMRect,
  vw: number,
  vh: number,
): boolean {
  // Never mistake our own actively zoomed/panned lightbox photo for a full-viewport backdrop!
  if (img.getAttribute('data-mui-lightbox-img') === 'true') {
    return false;
  }
  // Facebook's blurred ambient backdrop bleeds negatively outside the viewport (e.g. x=-40, y=-42)
  if (rect.left <= -8 && rect.top <= -8 && rect.width >= vw && rect.height >= vh) {
    return true;
  }
  const style = window.getComputedStyle(img);
  if (rect.width >= vw * 0.94 && rect.height >= vh * 0.94 && style.objectFit === 'cover') {
    return true;
  }
  if (rect.width >= vw * 0.96 && rect.height >= vh * 0.96 && style.pointerEvents === 'none') {
    return true;
  }
  return false;
}

function getClickableTrigger(img: HTMLImageElement, main: HTMLElement): HTMLElement {
  const link = img.closest<HTMLElement>('a[href]');
  if (link && main.contains(link)) return link;
  const btn = img.closest<HTMLElement>('[role="button"], button');
  if (btn && main.contains(btn)) return btn;
  return img;
}

function isMediaPagePreviewLink(img: HTMLImageElement, main: HTMLElement): boolean {
  const link = img.closest<HTMLAnchorElement>('a[href]');
  if (!link || !main.contains(link)) return false;
  const rawHref = (link.getAttribute('href') ?? '').trim();
  if (/\/messenger_media\b|\/photo\b/i.test(rawHref)) return true;
  try {
    const parsed = new URL(rawHref, window.location.origin);
    return parsed.pathname.startsWith('/messenger_media') || parsed.pathname.startsWith('/photo');
  } catch {
    return false;
  }
}

function isExternalLinkHref(href: string): boolean {
  const trimmed = href.trim();
  if (!trimmed || trimmed === '#' || trimmed.startsWith('javascript:')) return false;
  if (trimmed.startsWith('/messages')) return false;
  try {
    const parsed = new URL(trimmed, window.location.origin);
    if (parsed.hostname.endsWith('facebook.com') && parsed.pathname.startsWith('/messages')) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function isInteractiveMediaContainerVideo(trigger: HTMLElement): boolean {
  if (trigger.querySelector('video')) return true;
  const label = (trigger.getAttribute('aria-label') ?? trigger.getAttribute('title') ?? '').trim();
  if (label && VIDEO_OR_STICKER_LABEL_RX.test(label)) return true;

  const labeled = trigger.querySelector<HTMLElement>('[aria-label]');
  if (labeled) {
    const subLabel = (labeled.getAttribute('aria-label') ?? '').trim();
    if (subLabel && /(phát video|play video|\bvideo\b|\bgif\b)/i.test(subLabel)) {
      return true;
    }
  }
  return false;
}

/**
 * Matches inline/E2EE inbox photos that do NOT link to /messenger_media/
 * (group chats & channels use /messenger_media/ preview thumbnails that must open Facebook's
 * native media page to load the full-resolution image).
 */
export function isChatPhotoImage(img: HTMLImageElement, main: HTMLElement): boolean {
  if (!main.contains(img) || !isElementVisible(img)) return false;

  if (
    img.closest(
      `#${LIGHTBOX_MODAL_ID}, [role="navigation"], [role="banner"], [data-mui-right-sidebar="true"], [data-mui-chat-header="true"], [role="menu"], [role="dialog"], [role="textbox"], [aria-hidden="true"]`,
    )
  ) {
    return false;
  }

  // Group chat / non-E2EE preview thumbnails link to /messenger_media -> let Facebook open full-res page!
  if (isMediaPagePreviewLink(img, main)) return false;

  const src = img.currentSrc || img.src || '';
  if (!src || src.startsWith('data:image/svg')) return false;
  if (/\/emoji\.php\/|images\/emoji|static\.xx\.fbcdn\.net\/rsrc/i.test(src)) return false;

  const alt = (img.getAttribute('alt') ?? '').trim();
  if (alt && VIDEO_OR_STICKER_LABEL_RX.test(alt)) return false;

  const trigger = getClickableTrigger(img, main);
  if (isInteractiveMediaContainerVideo(trigger)) return false;

  const link = img.closest<HTMLAnchorElement>('a[href]');
  if (link && main.contains(link)) {
    const rawHref = link.getAttribute('href') ?? '';
    if (isExternalLinkHref(rawHref)) return false;
  }

  const inMessageArea =
    Boolean(
      img.closest(
        '[role="row"], [role="grid"], [role="log"], [data-scope="messages_table"], article, [data-mui-msg-stream="true"]',
      ),
    ) || Boolean(img.closest('[role="button"]'));
  if (!inMessageArea) return false;

  const style = window.getComputedStyle(img);
  const rect = img.getBoundingClientRect();
  const mainRect = main.getBoundingClientRect();
  if (rect.width > 0 && rect.height > 0) {
    if (rect.width < 96 || rect.height < 96) return false;
    if (
      mainRect.width > 0 &&
      mainRect.height > 0 &&
      rect.width >= mainRect.width * 0.88 &&
      rect.height >= mainRect.height * 0.82 &&
      style.objectFit === 'cover'
    ) {
      return false;
    }
    const radius = Number.parseFloat(style.borderRadius || '0');
    if (
      rect.width <= 120 &&
      rect.height <= 120 &&
      Math.abs(rect.width - rect.height) <= 4 &&
      (style.borderRadius === '50%' || radius >= rect.width * 0.48)
    ) {
      return false;
    }
  } else {
    if (mainRect.width > 0 && mainRect.height > 0) return false;
    const wAttr = Number(img.getAttribute('width') ?? 0);
    const hAttr = Number(img.getAttribute('height') ?? 0);
    if ((wAttr > 0 && wAttr < 96) || (hAttr > 0 && hAttr < 96)) return false;
  }

  return true;
}

export function collectThreadChatPhotos(
  doc: Document,
  preferredMain?: HTMLElement | null,
): ChatPhotoEntry[] {
  const main =
    preferredMain && preferredMain.isConnected ? preferredMain : findActiveMainContainer(doc);
  if (!main) return [];
  const imgs = Array.from(main.querySelectorAll<HTMLImageElement>('img'));
  const entries: ChatPhotoEntry[] = [];
  for (const img of imgs) {
    if (!isChatPhotoImage(img, main)) continue;
    const src = img.currentSrc || img.src;
    if (!src) continue;
    entries.push({ img, src, triggerEl: getClickableTrigger(img, main) });
  }
  return entries;
}

function findClickedChatPhoto(
  doc: Document,
  target: Element,
  clientX: number,
  clientY: number,
): ChatPhotoEntry | null {
  // Always resolve the [role="main"] containing the clicked element first so hidden stale
  // Facebook Home News Feed [role="main"] elements mounted earlier in DOM order never block clicks!
  const main = target.closest<HTMLElement>('[role="main"]') ?? findActiveMainContainer(doc);
  if (!main || !main.contains(target)) return null;

  const directBtn = target.closest<HTMLElement>('button, [role="button"]');
  if (directBtn && !directBtn.querySelector('img')) {
    return null;
  }

  if (target instanceof HTMLImageElement) {
    if (isChatPhotoImage(target, main)) {
      return {
        img: target,
        src: target.currentSrc || target.src,
        triggerEl: getClickableTrigger(target, main),
      };
    }
    return null;
  }

  const wrapper =
    target.closest<HTMLElement>('a[href], [role="button"], [role="row"]') ??
    (target.parentElement && main.contains(target.parentElement) ? target.parentElement : null);
  if (!wrapper || !main.contains(wrapper)) return null;

  const imgs = Array.from(wrapper.querySelectorAll<HTMLImageElement>('img')).filter((img) =>
    isChatPhotoImage(img, main),
  );
  if (imgs.length === 0) return null;

  if (imgs.length === 1) {
    const only = imgs[0];
    const r = only.getBoundingClientRect();
    if (
      r.width === 0 ||
      r.height === 0 ||
      (clientX >= r.left - 4 &&
        clientX <= r.right + 4 &&
        clientY >= r.top - 4 &&
        clientY <= r.bottom + 4)
    ) {
      return {
        img: only,
        src: only.currentSrc || only.src,
        triggerEl: getClickableTrigger(only, main),
      };
    }
    return null;
  }

  for (const img of imgs) {
    const r = img.getBoundingClientRect();
    if (
      r.width > 0 &&
      r.height > 0 &&
      clientX >= r.left - 4 &&
      clientX <= r.right + 4 &&
      clientY >= r.top - 4 &&
      clientY <= r.bottom + 4
    ) {
      return { img, src: img.currentSrc || img.src, triggerEl: getClickableTrigger(img, main) };
    }
  }
  return null;
}

/**
 * Finds the exact full-resolution foreground photo on Facebook's native /messenger_media* viewer
 * (used by group chats & channels), strictly rejecting blurred ambient backdrops & thumbnails.
 */
export function findNativeMediaViewerImage(doc: Document): HTMLImageElement | null {
  if (!isMessengerMediaRoute(window.location.pathname)) return null;

  const vw = doc.documentElement?.clientWidth || window.innerWidth || 1280;
  const vh = doc.documentElement?.clientHeight || window.innerHeight || 800;

  // Skip when a video is playing in the media viewer
  const videos = Array.from(doc.querySelectorAll<HTMLVideoElement>('video'));
  for (const video of videos) {
    if (
      video.closest(
        `[role="navigation"], [role="banner"], [data-mui-right-sidebar="true"], [role="grid"], #${MEDIA_CONTROLS_ID}`,
      )
    ) {
      continue;
    }
    if (!isElementVisible(video)) continue;
    const vr = video.getBoundingClientRect();
    if (vr.width >= 160 && vr.height >= 120) return null;
  }

  const rawImgs = Array.from(doc.querySelectorAll<HTMLImageElement>('img'));
  const candidates: Array<{ img: HTMLImageElement; rect: DOMRect }> = [];

  for (const img of rawImgs) {
    if (
      img.closest(
        `[role="navigation"], [role="banner"], [data-mui-right-sidebar="true"], [role="grid"], [role="row"], #${MEDIA_CONTROLS_ID}`,
      )
    ) {
      continue;
    }
    if (!isNativeImageVisible(img)) continue;
    if (img.closest('[aria-hidden="true"]')) continue;
    if (hasBlurFilterInChain(img, null)) continue;

    const src = img.currentSrc || img.src || '';
    if (!src || src.startsWith('data:image/svg')) continue;

    const rect = img.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      if (rect.width < 120 || rect.height < 120) continue;
      if (rect.top > vh * 0.78 && rect.height < 160) continue;
      if (isFullViewportCoverBackdrop(img, rect, vw, vh)) continue;
      candidates.push({ img, rect });
      continue;
    }

    const bodyHasLayout = (doc.body?.getBoundingClientRect().width ?? 0) > 0;
    if (
      img.getAttribute('data-visualcompletion') === 'media-vc-image' ||
      (!bodyHasLayout && Number(img.getAttribute('width') ?? 0) >= 120)
    ) {
      candidates.push({ img, rect });
    }
  }

  if (candidates.length === 0) return null;

  const candidateSet = new Set(candidates.map((c) => c.img));
  let best: { img: HTMLImageElement; score: number } | null = null;

  for (const { img, rect } of candidates) {
    let score = 0;
    if (img.getAttribute('data-mui-lightbox-img') === 'true') score += 350;
    if (img.getAttribute('data-visualcompletion') === 'media-vc-image') score += 500;
    if (img.closest('[role="dialog"]')) score += 300;
    if (window.getComputedStyle(img).pointerEvents !== 'none') score += 100;

    if (rect.width > 0 && rect.height > 0) {
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      if (Math.abs(cx - vw / 2) < vw * 0.25 && Math.abs(cy - vh / 2) < vh * 0.25) {
        score += 220;
      }
      if (typeof doc.elementsFromPoint === 'function') {
        const sx = Math.min(vw - 2, Math.max(2, Math.round(cx)));
        const sy = Math.min(vh - 2, Math.max(2, Math.round(cy)));
        const stack = doc.elementsFromPoint(sx, sy);
        const myIdx = stack.indexOf(img);
        if (myIdx !== -1) {
          let anotherAbove = false;
          for (let i = 0; i < myIdx; i++) {
            const above = stack[i];
            if (above instanceof HTMLImageElement && candidateSet.has(above)) {
              anotherAbove = true;
              break;
            }
          }
          score += anotherAbove ? -800 : 1000 - Math.min(200, myIdx * 20);
        }
      }
      const areaRatio = Math.min(1, (rect.width * rect.height) / Math.max(1, vw * vh));
      score += Math.round(areaRatio * 180);
    }

    if (!best || score > best.score) {
      best = { img, score };
    }
  }

  return best?.img ?? null;
}

async function copyImageToClipboard(imgEl: HTMLImageElement, src: string): Promise<boolean> {
  if (
    typeof navigator === 'undefined' ||
    !navigator.clipboard?.write ||
    typeof ClipboardItem === 'undefined'
  ) {
    return false;
  }
  try {
    const canvas = document.createElement('canvas');
    const w = imgEl.naturalWidth || imgEl.width;
    const h = imgEl.naturalHeight || imgEl.height;
    if (w > 0 && h > 0) {
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(imgEl, 0, 0, w, h);
        const blob = await new Promise<Blob | null>((resolve) =>
          canvas.toBlob((b) => resolve(b), 'image/png'),
        );
        if (blob) {
          await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
          return true;
        }
      }
    }
  } catch {
    // Fallback to fetching blob directly
  }

  try {
    const resp = await fetch(src);
    const rawBlob = await resp.blob();
    if (rawBlob.type === 'image/png') {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': rawBlob })]);
      return true;
    }
    const bitmap = await createImageBitmap(rawBlob);
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    canvas.getContext('2d')?.drawImage(bitmap, 0, 0);
    bitmap.close();
    const pngBlob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), 'image/png'),
    );
    if (pngBlob) {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': pngBlob })]);
      return true;
    }
  } catch {
    return false;
  }
  return false;
}

/** Reads the format from the file signature, because a blob can carry no MIME type or a wrong one. */
async function detectImageExtension(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.slice(0, 12).arrayBuffer());
  const ascii = String.fromCharCode(...bytes);
  if (ascii.startsWith('\xff\xd8\xff')) return 'jpg';
  if (ascii.startsWith('GIF8')) return 'gif';
  if (ascii.startsWith('RIFF') && ascii.slice(8) === 'WEBP') return 'webp';
  if (ascii.slice(4) === 'ftypavif') return 'avif';
  return 'png';
}

async function downloadImage(doc: Document, src: string): Promise<void> {
  const triggerAnchor = (href: string, extension: string): void => {
    const a = doc.createElement('a');
    a.href = href;
    a.download = `messenger-photo-${Date.now()}.${extension}`;
    a.rel = 'noopener noreferrer';
    a.style.display = 'none';
    doc.body?.appendChild(a);
    a.click();
    a.remove();
  };

  if (src.startsWith('blob:') || src.startsWith('data:')) {
    let extension = 'png';
    try {
      extension = await detectImageExtension(await (await fetch(src)).blob());
    } catch {
      // The file itself is still downloadable when its bytes cannot be inspected
    }
    triggerAnchor(src, extension);
    return;
  }

  try {
    const resp = await fetch(src);
    const blob = await resp.blob();
    const extension = await detectImageExtension(blob);
    const objectUrl = URL.createObjectURL(blob);
    triggerAnchor(objectUrl, extension);
    setTimeout(() => URL.revokeObjectURL(objectUrl), 4000);
  } catch {
    window.open(src, '_blank', 'noopener,noreferrer');
  }
}

export function createMediaLightboxController(
  doc: Document,
  options: MediaLightboxOptions,
): MediaLightboxController {
  let started = false;
  let bypassNextNativeClick = false;

  // --- Mode A: Standalone Custom Lightbox (for Inbox / E2EE chats) ---
  let modalOpen = false;
  let photos: ChatPhotoEntry[] = [];
  let currentIndex = 0;
  let modalEl: HTMLDivElement | null = null;
  let modalImgEl: HTMLImageElement | null = null;
  let counterEl: HTMLSpanElement | null = null;
  let modalZoomLabelEl: HTMLSpanElement | null = null;
  let prevBtnEl: HTMLButtonElement | null = null;
  let nextBtnEl: HTMLButtonElement | null = null;
  let copyBtnEl: HTMLButtonElement | null = null;
  let stripEl: HTMLDivElement | null = null;
  // a swipe that moves the photo sideways to reach the next or the previous one (not zoomed in)
  let swiping = false;
  let swipeDx = 0;
  let wheelSwipeSum = 0;
  let wheelSwipeLastAt = 0;
  let wheelSwipeLockedUntil = 0;
  let copyTimer: ReturnType<typeof setTimeout> | null = null;
  let openPathname = '';

  // --- Mode B: Native /messenger_media* Right Rail (for Group chats & full-res media page) ---
  let nativeImg: HTMLImageElement | null = null;
  let nativeRailEl: HTMLDivElement | null = null;
  let nativeZoomLabelEl: HTMLSpanElement | null = null;
  let lastNativeSrc = '';
  let lastNativeSearch = '';
  const nativeRetryTimers = new Set<ReturnType<typeof setTimeout>>();

  const clearNativeRetries = (): void => {
    for (const t of nativeRetryTimers) clearTimeout(t);
    nativeRetryTimers.clear();
  };

  const scheduleNativeRetries = (): void => {
    if (nativeRetryTimers.size > 0) return;
    for (const delay of [120, 320, 700, 1400]) {
      const t = setTimeout(() => {
        nativeRetryTimers.delete(t);
        if (!modalOpen && options.isEnabled() && isMessengerMediaRoute(window.location.pathname)) {
          sync();
        }
      }, delay);
      nativeRetryTimers.add(t);
    }
  };

  // Shared transform state (only one mode is ever active at a time)
  let scale = 1;
  let rotation = 0;
  let panX = 0;
  let panY = 0;
  let dragging = false;
  let dragMoved = false;
  let dragStartX = 0;
  let dragStartY = 0;
  let dragOriginPanX = 0;
  let dragOriginPanY = 0;
  let cachedOrigin: { x: number; y: number } | null = null;
  let lastPointerX: number | null = null;
  let lastPointerY: number | null = null;
  let lastPointerOverMedia = false;

  const roundPan = (v: number): number => {
    const r = Math.round(v * 10) / 10;
    return Object.is(r, -0) ? 0 : r;
  };

  const clampPan = (nx: number, ny: number, targetScale: number): { x: number; y: number } => {
    if (targetScale <= 1) return { x: 0, y: 0 };
    const vw = doc.documentElement?.clientWidth || window.innerWidth || 1280;
    const vh = doc.documentElement?.clientHeight || window.innerHeight || 800;
    const maxPanX = Math.round(vw * 0.65 * targetScale);
    const maxPanY = Math.round(vh * 0.65 * targetScale);
    return {
      x: Math.min(maxPanX, Math.max(-maxPanX, roundPan(nx))),
      y: Math.min(maxPanY, Math.max(-maxPanY, roundPan(ny))),
    };
  };

  const getActiveImageOrigin = (): { x: number; y: number } => {
    const vw = doc.documentElement?.clientWidth || window.innerWidth || 1280;
    const vh = doc.documentElement?.clientHeight || window.innerHeight || 800;
    const activeImg = modalOpen ? modalImgEl : nativeImg;
    if (scale === 1 && panX === 0 && panY === 0) {
      if (activeImg && activeImg.isConnected) {
        const rect = activeImg.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          cachedOrigin = {
            x: rect.left + rect.width / 2,
            y: rect.top + rect.height / 2,
          };
          return cachedOrigin;
        }
      }
      cachedOrigin = null;
      return { x: vw / 2, y: vh / 2 };
    }
    if (cachedOrigin) return cachedOrigin;
    if (activeImg && activeImg.isConnected) {
      const rect = activeImg.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        return {
          x: rect.left + rect.width / 2 - panX,
          y: rect.top + rect.height / 2 - panY,
        };
      }
    }
    return { x: vw / 2, y: vh / 2 };
  };

  const createBtn = (
    label: string,
    text: string,
    title: string,
    className: string,
    onClick: () => void,
  ): HTMLButtonElement => {
    const btn = doc.createElement('button');
    btn.type = 'button';
    btn.className = className;
    btn.setAttribute('aria-label', label);
    btn.title = title;
    btn.textContent = text;
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      onClick();
    });
    return btn;
  };

  // Assigning textContent always emits a childList mutation, even for identical text. This runs on
  // every sync(), and the page observer turns mutations into new syncs, so unchanged text must be skipped.
  const setText = (el: HTMLElement | null, text: string): void => {
    if (el && el.textContent !== text) el.textContent = text;
  };

  const updateZoomLabels = (): void => {
    const text = `${Math.round(scale * 100)}%`;
    setText(modalZoomLabelEl, text);
    setText(nativeZoomLabelEl, text);
    if (counterEl) {
      setText(counterEl, photos.length > 1 ? `${currentIndex + 1} / ${photos.length}` : '');
      counterEl.style.display = photos.length > 1 ? '' : 'none';
    }
    if (prevBtnEl) {
      prevBtnEl.style.display = photos.length > 1 ? '' : 'none';
      prevBtnEl.disabled = currentIndex <= 0;
    }
    if (nextBtnEl) {
      nextBtnEl.style.display = photos.length > 1 ? '' : 'none';
      nextBtnEl.disabled = currentIndex >= photos.length - 1;
    }
  };

  const applyTransform = (animate = true): void => {
    if (modalOpen && modalImgEl) {
      modalImgEl.style.transition =
        animate && !dragging ? 'transform 170ms cubic-bezier(0.22, 1, 0.36, 1)' : 'none';
      modalImgEl.style.transform = `translate3d(${panX}px, ${panY}px, 0) scale(${scale}) rotate(${rotation}deg)`;
      modalImgEl.setAttribute('data-zoomed', scale > 1 ? 'true' : 'false');
      modalImgEl.setAttribute('data-dragging', dragging ? 'true' : 'false');
    } else if (nativeImg) {
      const normalizedRot = ((rotation % 360) + 360) % 360;
      const isIdentity = scale === 1 && normalizedRot === 0 && panX === 0 && panY === 0;
      if (isIdentity) {
        nativeImg.style.removeProperty('transform');
        nativeImg.style.removeProperty('transform-origin');
        nativeImg.style.removeProperty('transition');
        nativeImg.setAttribute('data-mui-lightbox-zoomed', 'false');
      } else {
        nativeImg.style.transformOrigin = 'center center';
        nativeImg.style.transition =
          animate && !dragging ? 'transform 160ms cubic-bezier(0.22, 1, 0.36, 1)' : 'none';
        nativeImg.style.transform = `translate3d(${panX}px, ${panY}px, 0) scale(${scale}) rotate(${rotation}deg)`;
        nativeImg.setAttribute('data-mui-lightbox-zoomed', scale > 1 ? 'true' : 'false');
      }
      if (dragging) {
        nativeImg.setAttribute('data-mui-lightbox-dragging', 'true');
      } else {
        nativeImg.removeAttribute('data-mui-lightbox-dragging');
      }
    }
    updateZoomLabels();
  };

  const resetTransform = (animate = true): void => {
    scale = 1;
    rotation = 0;
    panX = 0;
    panY = 0;
    dragging = false;
    cachedOrigin = null;
    applyTransform(animate);
  };

  const setZoom = (
    rawScale: number,
    animate = true,
    focalClientX?: number,
    focalClientY?: number,
  ): void => {
    const prevScale = scale;
    const maxS = modalOpen ? MAX_SCALE : NATIVE_MAX_SCALE;
    const clamped = Math.min(maxS, Math.max(MIN_SCALE, Math.round(rawScale * 100) / 100));
    const nextScale = clamped < 1.03 ? 1 : clamped;

    let nextPanX = panX;
    let nextPanY = panY;
    if (nextScale <= 1) {
      nextPanX = 0;
      nextPanY = 0;
      cachedOrigin = null;
    } else if (
      typeof focalClientX === 'number' &&
      typeof focalClientY === 'number' &&
      prevScale > 0 &&
      nextScale !== prevScale
    ) {
      const origin = getActiveImageOrigin();
      const dx = focalClientX - origin.x;
      const dy = focalClientY - origin.y;
      const ratio = nextScale / prevScale;
      nextPanX = dx - (dx - panX) * ratio;
      nextPanY = dy - (dy - panY) * ratio;
    }

    scale = nextScale;
    const clampedPan = clampPan(nextPanX, nextPanY, scale);
    panX = clampedPan.x;
    panY = clampedPan.y;
    applyTransform(animate);
  };

  const rotateBy = (deltaDeg: number): void => {
    rotation += deltaDeg;
    applyTransform(true);
  };

  const setSvgIcon = (btn: HTMLButtonElement, kind: 'zoom-in' | 'zoom-out' | 'rotate'): void => {
    const svgNS = 'http://www.w3.org/2000/svg';
    const svg = doc.createElementNS(svgNS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('width', '20');
    svg.setAttribute('height', '20');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '2.2');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');

    const addPath = (d: string): void => {
      const p = doc.createElementNS(svgNS, 'path');
      p.setAttribute('d', d);
      svg.appendChild(p);
    };

    if (kind === 'zoom-in') {
      addPath('M12 5v14');
      addPath('M5 12h14');
    } else if (kind === 'zoom-out') {
      addPath('M5 12h14');
    } else {
      addPath('M21 12a9 9 0 1 1-2.64-6.36');
      addPath('M21 3v6h-6');
    }

    btn.textContent = '';
    btn.appendChild(svg);
  };

  const buildControlRail = (): { rail: HTMLDivElement; zoomLabel: HTMLSpanElement } => {
    const rail = doc.createElement('div');
    rail.id = MEDIA_CONTROLS_ID;
    rail.setAttribute('role', 'toolbar');
    rail.setAttribute('aria-orientation', 'vertical');
    rail.setAttribute('aria-label', 'Media lightbox controls');

    const zoomInBtn = createBtn('Zoom in', '', 'Zoom in (+)', 'mui-ml-btn', () =>
      setZoom(scale + ZOOM_STEP),
    );
    setSvgIcon(zoomInBtn, 'zoom-in');

    const zoomLabel = doc.createElement('span');
    zoomLabel.className = 'mui-ml-zoom';
    zoomLabel.textContent = '100%';

    const zoomOutBtn = createBtn('Zoom out', '', 'Zoom out (-)', 'mui-ml-btn', () =>
      setZoom(scale - ZOOM_STEP),
    );
    setSvgIcon(zoomOutBtn, 'zoom-out');

    const sep = doc.createElement('span');
    sep.className = 'mui-ml-sep';
    sep.setAttribute('aria-hidden', 'true');

    const rotRightBtn = createBtn('Rotate 90 degrees', '', 'Rotate 90° (R)', 'mui-ml-btn', () =>
      rotateBy(90),
    );
    setSvgIcon(rotRightBtn, 'rotate');

    rail.append(zoomInBtn, zoomLabel, zoomOutBtn, sep, rotRightBtn);
    return { rail, zoomLabel };
  };

  // --- Mode B helpers (Native /messenger_media*) ---
  const releaseNativeImage = (): void => {
    if (nativeImg) {
      nativeImg.style.removeProperty('transform');
      nativeImg.style.removeProperty('transform-origin');
      nativeImg.style.removeProperty('transition');
      nativeImg.removeAttribute('data-mui-lightbox-img');
      nativeImg.removeAttribute('data-mui-lightbox-zoomed');
      nativeImg.removeAttribute('data-mui-lightbox-dragging');
      nativeImg = null;
    }
    lastNativeSrc = '';
    lastNativeSearch = '';
    if (!modalOpen) {
      scale = 1;
      rotation = 0;
      panX = 0;
      panY = 0;
      dragging = false;
      cachedOrigin = null;
    }
  };

  const removeNativeRail = (): void => {
    nativeRailEl?.remove();
    nativeRailEl = null;
    nativeZoomLabelEl = null;
    if (!modalOpen) {
      doc.getElementById(MEDIA_CONTROLS_ID)?.remove();
    }
  };

  const ensureNativeRail = (): void => {
    if (nativeRailEl && nativeRailEl.isConnected) {
      updateZoomLabels();
      return;
    }
    removeNativeRail();
    const { rail, zoomLabel } = buildControlRail();
    (doc.body ?? doc.documentElement)?.appendChild(rail);
    nativeRailEl = rail;
    nativeZoomLabelEl = zoomLabel;
    updateZoomLabels();
  };

  // --- Mode A helpers (Standalone Inbox Modal) ---
  const slideIn = (direction: number): void => {
    const img = modalImgEl;
    if (!img || direction === 0 || typeof img.animate !== 'function') return;
    if (doc.documentElement.getAttribute('data-mui-more-anim') === 'off') return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    img.animate(
      [
        { translate: `${direction * 56}px 0`, opacity: 0 },
        { translate: '0 0', opacity: 1 },
      ],
      { duration: 220, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
    );
  };

  /** Marks the open photo in the strip and brings it to the middle of it. */
  const syncStrip = (animate: boolean): void => {
    if (!stripEl) return;
    const thumbs = Array.from(stripEl.children) as HTMLElement[];
    thumbs.forEach((thumb, i) => {
      if (i === currentIndex) thumb.setAttribute('aria-current', 'true');
      else thumb.removeAttribute('aria-current');
    });
    const active = thumbs[currentIndex];
    if (!active) return;
    const left = active.offsetLeft - (stripEl.clientWidth - active.offsetWidth) / 2;
    if (animate && typeof stripEl.scrollTo === 'function') {
      stripEl.scrollTo({ left, behavior: 'smooth' });
    } else {
      stripEl.scrollLeft = left;
    }
  };

  const showModalPhotoAt = (index: number, animate = true): void => {
    if (photos.length === 0) return;
    const previous = currentIndex;
    currentIndex = Math.min(photos.length - 1, Math.max(0, index));
    const entry = photos[currentIndex];
    if (modalImgEl && entry) {
      modalImgEl.src = entry.src;
      modalImgEl.alt = entry.img.alt || 'Chat image';
      modalImgEl.style.translate = '';
    }
    resetTransform(false);
    syncStrip(animate);
    if (animate) slideIn(Math.sign(currentIndex - previous));
  };

  const closeModal = (): void => {
    if (copyTimer !== null) {
      clearTimeout(copyTimer);
      copyTimer = null;
    }
    modalEl?.remove();
    modalEl = null;
    modalImgEl = null;
    counterEl = null;
    modalZoomLabelEl = null;
    prevBtnEl = null;
    nextBtnEl = null;
    copyBtnEl = null;
    stripEl = null;
    swiping = false;
    swipeDx = 0;
    doc.getElementById(LIGHTBOX_MODAL_ID)?.remove();
    modalOpen = false;
    dragging = false;
    photos = [];
    currentIndex = 0;
    openPathname = '';
  };

  const openNativeFacebookViewer = (): void => {
    const entry = photos[currentIndex];
    closeModal();
    if (!entry || !entry.triggerEl.isConnected) return;
    bypassNextNativeClick = true;
    try {
      entry.triggerEl.click();
    } finally {
      bypassNextNativeClick = false;
    }
  };

  const handleCopy = (): void => {
    const entry = photos[currentIndex];
    if (!modalImgEl || !entry) return;
    void copyImageToClipboard(modalImgEl, entry.src).then((ok) => {
      if (!copyBtnEl) return;
      copyBtnEl.textContent = ok ? 'Copied' : 'Copy';
      if (copyTimer !== null) clearTimeout(copyTimer);
      copyTimer = setTimeout(() => {
        copyTimer = null;
        if (copyBtnEl) copyBtnEl.textContent = 'Copy';
      }, 1300);
    });
  };

  /** A two-finger swipe on a trackpad: one photo per swipe, the tail of the inertia is ignored. */
  const swipeByWheel = (deltaX: number): void => {
    const now = Date.now();
    if (now < wheelSwipeLockedUntil) {
      wheelSwipeLockedUntil = now + 120;
      return;
    }
    if (now - wheelSwipeLastAt > 220) wheelSwipeSum = 0;
    wheelSwipeLastAt = now;
    wheelSwipeSum += deltaX;
    if (Math.abs(wheelSwipeSum) < 60) return;
    const target = currentIndex + (wheelSwipeSum > 0 ? 1 : -1);
    wheelSwipeSum = 0;
    wheelSwipeLockedUntil = now + 360;
    if (target >= 0 && target < photos.length) showModalPhotoAt(target);
  };

  const buildStrip = (): HTMLDivElement => {
    const strip = doc.createElement('div');
    strip.className = 'mui-lb-strip';
    strip.setAttribute('role', 'toolbar');
    strip.setAttribute('aria-label', 'Photos in this chat');
    photos.forEach((photo, i) => {
      const thumb = doc.createElement('button');
      thumb.type = 'button';
      thumb.className = 'mui-lb-thumb';
      thumb.setAttribute('aria-label', `Photo ${i + 1} of ${photos.length}`);
      const pic = doc.createElement('img');
      pic.src = photo.src;
      pic.alt = '';
      pic.draggable = false;
      pic.loading = 'lazy';
      pic.decoding = 'async';
      thumb.appendChild(pic);
      thumb.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        showModalPhotoAt(i);
      });
      strip.appendChild(thumb);
    });
    // a mouse wheel scrolls the strip sideways, and never the page behind
    strip.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        e.stopPropagation();
        strip.scrollLeft += Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      },
      { passive: false },
    );
    return strip;
  };

  const openModal = (entry: ChatPhotoEntry): void => {
    releaseNativeImage();
    removeNativeRail();
    closeModal();

    const clickedMain = entry.img.closest<HTMLElement>('[role="main"]');
    const collected = collectThreadChatPhotos(doc, clickedMain);
    let idx = collected.findIndex((c) => c.img === entry.img);
    if (idx === -1) {
      photos = [entry];
      idx = 0;
    } else {
      photos = collected;
    }
    currentIndex = idx;
    openPathname = window.location.pathname;
    modalOpen = true;

    const modal = doc.createElement('div');
    modal.id = LIGHTBOX_MODAL_ID;
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.setAttribute('aria-label', 'Image viewer');

    const topBar = doc.createElement('div');
    topBar.className = 'mui-lb-topbar';

    const counter = doc.createElement('span');
    counter.className = 'mui-lb-counter';

    const actions = doc.createElement('div');
    actions.className = 'mui-lb-actions';

    const copyBtn = createBtn(
      'Copy image',
      'Copy',
      'Copy image (C)',
      'mui-lb-pill-btn',
      handleCopy,
    );
    const dlBtn = createBtn(
      'Download image',
      'Download',
      'Download image',
      'mui-lb-pill-btn',
      () => {
        const curr = photos[currentIndex];
        if (curr) void downloadImage(doc, curr.src);
      },
    );
    const fbBtn = createBtn(
      'Open in Facebook viewer',
      'Facebook',
      'Open in Facebook native viewer',
      'mui-lb-pill-btn',
      openNativeFacebookViewer,
    );
    const closeBtn = createBtn(
      'Close viewer',
      '×',
      'Close (Esc)',
      'mui-lb-icon-btn mui-lb-close',
      closeModal,
    );

    actions.append(copyBtn, dlBtn, fbBtn, closeBtn);
    topBar.append(counter, actions);

    const stage = doc.createElement('div');
    stage.className = 'mui-lb-stage';

    const img = doc.createElement('img');
    img.className = 'mui-lb-img';
    img.draggable = false;

    img.addEventListener('dblclick', (e) => {
      e.preventDefault();
      e.stopPropagation();
      setZoom(scale > 1.05 ? 1 : 2.2, true, e.clientX, e.clientY);
    });

    img.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || scale <= 1) return;
      e.preventDefault();
      e.stopPropagation();
      dragging = true;
      dragMoved = false;
      dragStartX = e.clientX;
      dragStartY = e.clientY;
      dragOriginPanX = panX;
      dragOriginPanY = panY;
      applyTransform(false);
    });

    stage.appendChild(img);

    // Not zoomed in, a drag moves the photo sideways to the next or the previous one.
    stage.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || scale > 1 || photos.length < 2) return;
      swiping = true;
      swipeDx = 0;
      dragMoved = false;
      dragStartX = e.clientX;
      dragStartY = e.clientY;
    });

    stage.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (scale <= 1 && photos.length > 1 && Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
          swipeByWheel(e.deltaX);
          return;
        }
        const factor = 1 - e.deltaY * 0.002;
        setZoom(scale * factor, false, e.clientX, e.clientY);
      },
      { passive: false },
    );

    stage.addEventListener('click', (e) => {
      if (dragMoved) {
        dragMoved = false;
        return;
      }
      if (e.target === stage) {
        closeModal();
      }
    });

    const prevBtn = createBtn(
      'Previous photo',
      '‹',
      'Previous photo (←)',
      'mui-lb-nav-btn mui-lb-prev',
      () => showModalPhotoAt(currentIndex - 1),
    );
    const nextBtn = createBtn(
      'Next photo',
      '›',
      'Next photo (→)',
      'mui-lb-nav-btn mui-lb-next',
      () => showModalPhotoAt(currentIndex + 1),
    );

    const { rail, zoomLabel } = buildControlRail();

    modal.append(stage, topBar, prevBtn, nextBtn, rail);
    if (photos.length > 1) {
      stripEl = buildStrip();
      modal.setAttribute('data-strip', 'true');
      modal.appendChild(stripEl);
    }
    (doc.body ?? doc.documentElement)?.appendChild(modal);

    modalEl = modal;
    modalImgEl = img;
    counterEl = counter;
    modalZoomLabelEl = zoomLabel;
    prevBtnEl = prevBtn;
    nextBtnEl = nextBtn;
    copyBtnEl = copyBtn;

    showModalPhotoAt(currentIndex, false);
  };

  // --- Shared Document Event Handlers ---
  const isNativeInteractiveControl = (target: Element): boolean =>
    Boolean(
      target.closest(
        `#${MEDIA_CONTROLS_ID}, button, [role="button"], a, [role="navigation"], [role="menu"]`,
      ),
    );

  const isOverNativeImg = (target: Element | null, clientX: number, clientY: number): boolean => {
    if (!nativeImg || !target || isNativeInteractiveControl(target)) return false;
    if (target === nativeImg || nativeImg.contains(target)) return true;
    const r = nativeImg.getBoundingClientRect();
    return (
      r.width > 0 &&
      r.height > 0 &&
      clientX >= r.left &&
      clientX <= r.right &&
      clientY >= r.top &&
      clientY <= r.bottom
    );
  };

  const onDocumentClickCapture = (event: MouseEvent): void => {
    if (!options.isEnabled() || bypassNextNativeClick || modalOpen) return;
    if (event.button !== 0) return;
    if (event.shiftKey || event.metaKey || event.ctrlKey || event.altKey) return;
    if (
      !isMessagesRoute(window.location.pathname) ||
      isMessengerMediaRoute(window.location.pathname)
    ) {
      return;
    }

    const target = event.target instanceof Element ? event.target : null;
    if (!target) return;

    const hit = findClickedChatPhoto(doc, target, event.clientX, event.clientY);
    if (!hit) return;

    event.preventDefault();
    event.stopPropagation();
    event.stopImmediatePropagation();
    openModal(hit);
  };

  const onNativeWheelCapture = (event: WheelEvent): void => {
    if (modalOpen || !options.isEnabled() || !nativeImg || !nativeImg.isConnected) return;
    if (!isMessengerMediaRoute(window.location.pathname)) return;
    const target = event.target instanceof Element ? event.target : null;
    if (!isOverNativeImg(target, event.clientX, event.clientY)) return;
    event.preventDefault();
    event.stopPropagation();
    const factor = 1 - event.deltaY * 0.0018;
    setZoom(scale * factor, false, event.clientX, event.clientY);
  };

  const onNativeDblClickCapture = (event: MouseEvent): void => {
    if (modalOpen || !options.isEnabled() || !nativeImg || !nativeImg.isConnected) return;
    if (!isMessengerMediaRoute(window.location.pathname)) return;
    const target = event.target instanceof Element ? event.target : null;
    if (!isOverNativeImg(target, event.clientX, event.clientY)) return;
    event.preventDefault();
    event.stopPropagation();
    setZoom(scale > 1.05 ? 1 : 2, true, event.clientX, event.clientY);
  };

  const onNativePointerDownCapture = (event: PointerEvent): void => {
    if (modalOpen || !options.isEnabled() || !nativeImg || !nativeImg.isConnected) return;
    if (event.button !== 0 || scale <= 1) return;
    if (!isMessengerMediaRoute(window.location.pathname)) return;
    const target = event.target instanceof Element ? event.target : null;
    if (!isOverNativeImg(target, event.clientX, event.clientY)) return;
    event.preventDefault();
    dragging = true;
    dragStartX = event.clientX;
    dragStartY = event.clientY;
    dragOriginPanX = panX;
    dragOriginPanY = panY;
    applyTransform(false);
  };

  const onDragStartCapture = (event: DragEvent): void => {
    if (nativeImg && event.target === nativeImg && scale > 1) {
      event.preventDefault();
    }
  };

  const onPointerMove = (event: PointerEvent): void => {
    if (modalOpen || (nativeImg && nativeImg.isConnected)) {
      lastPointerX = event.clientX;
      lastPointerY = event.clientY;
      const target = event.target instanceof Element ? event.target : null;
      lastPointerOverMedia = modalOpen
        ? Boolean(
            target &&
            !target.closest(
              `#${MEDIA_CONTROLS_ID}, .mui-lb-topbar, .mui-lb-nav-btn, .mui-lb-strip`,
            ),
          )
        : isOverNativeImg(target, event.clientX, event.clientY);
    }
    if (swiping && modalOpen && modalImgEl) {
      const raw = event.clientX - dragStartX;
      if (Math.abs(raw) > 3 || Math.abs(event.clientY - dragStartY) > 3) dragMoved = true;
      // past the first or the last photo the drag gives way grudgingly
      const atEdge =
        (raw > 0 && currentIndex <= 0) || (raw < 0 && currentIndex >= photos.length - 1);
      swipeDx = atEdge ? raw * 0.3 : raw;
      modalImgEl.style.transition = 'none';
      modalImgEl.style.translate = `${swipeDx}px 0`;
      return;
    }
    if (!dragging || (!modalOpen && !nativeImg)) return;
    const dx = event.clientX - dragStartX;
    const dy = event.clientY - dragStartY;
    if (Math.abs(dx) > 3 || Math.abs(dy) > 3) {
      dragMoved = true;
    }
    const next = clampPan(dragOriginPanX + dx, dragOriginPanY + dy, scale);
    panX = next.x;
    panY = next.y;
    applyTransform(false);
  };

  const onWindowResize = (): void => {
    cachedOrigin = null;
  };

  const onPointerUp = (): void => {
    if (swiping) {
      swiping = false;
      const dx = swipeDx;
      swipeDx = 0;
      const target = currentIndex + (dx < 0 ? 1 : -1);
      if (Math.abs(dx) >= SWIPE_DISTANCE && target >= 0 && target < photos.length) {
        showModalPhotoAt(target);
      } else if (modalImgEl) {
        modalImgEl.style.transition = 'translate 200ms cubic-bezier(0.22, 1, 0.36, 1)';
        modalImgEl.style.translate = '';
      }
      return;
    }
    if (!dragging) return;
    dragging = false;
    applyTransform(false);
  };

  const onKeyDownCapture = (event: KeyboardEvent): void => {
    if (modalOpen) {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        event.stopImmediatePropagation();
        closeModal();
        return;
      }
      if (event.metaKey || event.ctrlKey || event.altKey) {
        if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'c') {
          const selection = window.getSelection?.()?.toString() ?? '';
          if (!selection) {
            event.preventDefault();
            handleCopy();
          }
        }
        return;
      }
      if (event.key === 'ArrowLeft') {
        event.preventDefault();
        event.stopPropagation();
        showModalPhotoAt(currentIndex - 1);
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        event.stopPropagation();
        showModalPhotoAt(currentIndex + 1);
      } else if (event.key === 'r' || event.key === 'R') {
        event.preventDefault();
        event.stopPropagation();
        rotateBy(event.shiftKey ? -90 : 90);
      } else if (event.key === '+' || event.key === '=') {
        event.preventDefault();
        event.stopPropagation();
        setZoom(
          scale + ZOOM_STEP,
          true,
          lastPointerOverMedia ? (lastPointerX ?? undefined) : undefined,
          lastPointerOverMedia ? (lastPointerY ?? undefined) : undefined,
        );
      } else if (event.key === '-' || event.key === '_') {
        event.preventDefault();
        event.stopPropagation();
        setZoom(
          scale - ZOOM_STEP,
          true,
          lastPointerOverMedia ? (lastPointerX ?? undefined) : undefined,
          lastPointerOverMedia ? (lastPointerY ?? undefined) : undefined,
        );
      } else if (event.key === '0') {
        event.preventDefault();
        event.stopPropagation();
        resetTransform(true);
      } else if (event.key === 'c' || event.key === 'C') {
        event.preventDefault();
        event.stopPropagation();
        handleCopy();
      }
      return;
    }

    // Mode B keyboard shortcuts on /messenger_media*
    if (!options.isEnabled() || !nativeImg || !nativeImg.isConnected) return;
    if (!isMessengerMediaRoute(window.location.pathname)) return;
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    if (isEditableElement(doc.activeElement) || isEditableElement(event.target)) return;

    if (event.key === 'r' || event.key === 'R') {
      event.preventDefault();
      rotateBy(event.shiftKey ? -90 : 90);
    } else if (event.key === '+' || event.key === '=') {
      event.preventDefault();
      setZoom(
        scale + ZOOM_STEP,
        true,
        lastPointerOverMedia ? (lastPointerX ?? undefined) : undefined,
        lastPointerOverMedia ? (lastPointerY ?? undefined) : undefined,
      );
    } else if (event.key === '-' || event.key === '_') {
      event.preventDefault();
      setZoom(
        scale - ZOOM_STEP,
        true,
        lastPointerOverMedia ? (lastPointerX ?? undefined) : undefined,
        lastPointerOverMedia ? (lastPointerY ?? undefined) : undefined,
      );
    } else if (event.key === '0') {
      event.preventDefault();
      resetTransform(true);
    }
  };

  const sync = (): void => {
    if (!options.isEnabled() || !isMessagesRoute(window.location.pathname)) {
      clearNativeRetries();
      if (modalOpen) closeModal();
      releaseNativeImage();
      removeNativeRail();
      return;
    }

    if (modalOpen) {
      clearNativeRetries();
      if (openPathname && window.location.pathname !== openPathname) {
        closeModal();
      }
      return;
    }

    if (!isMessengerMediaRoute(window.location.pathname)) {
      clearNativeRetries();
      releaseNativeImage();
      removeNativeRail();
      return;
    }

    const found = findNativeMediaViewerImage(doc);
    if (!found) {
      releaseNativeImage();
      removeNativeRail();
      scheduleNativeRetries();
      return;
    }

    clearNativeRetries();

    const currentSrc = found.currentSrc || found.src || '';
    const currentSearch = window.location.search || '';
    const mediaChanged =
      found !== nativeImg || currentSrc !== lastNativeSrc || currentSearch !== lastNativeSearch;

    if (found !== nativeImg) {
      releaseNativeImage();
      nativeImg = found;
      nativeImg.setAttribute('data-mui-lightbox-img', 'true');
    }

    if (mediaChanged) {
      lastNativeSrc = currentSrc;
      lastNativeSearch = currentSearch;
      resetTransform(false);
    }

    ensureNativeRail();
  };

  const onRouteSignal = (): void => {
    sync();
  };

  const onImageLoadCapture = (event: Event): void => {
    if (!options.isEnabled() || modalOpen) return;
    if (
      event.target instanceof HTMLImageElement &&
      isMessengerMediaRoute(window.location.pathname)
    ) {
      sync();
    }
  };

  const onTransitionEndCapture = (event: Event): void => {
    if (!options.isEnabled() || modalOpen || nativeImg) return;
    if (
      event.target instanceof HTMLImageElement &&
      isMessengerMediaRoute(window.location.pathname)
    ) {
      sync();
    }
  };

  return {
    start() {
      if (!started) {
        started = true;
        doc.addEventListener('click', onDocumentClickCapture, true);
        doc.addEventListener('wheel', onNativeWheelCapture, { capture: true, passive: false });
        doc.addEventListener('dblclick', onNativeDblClickCapture, true);
        doc.addEventListener('pointerdown', onNativePointerDownCapture, true);
        doc.addEventListener('dragstart', onDragStartCapture, true);
        doc.addEventListener('keydown', onKeyDownCapture, true);
        doc.addEventListener('load', onImageLoadCapture, true);
        doc.addEventListener('transitionend', onTransitionEndCapture, true);
        window.addEventListener('pointermove', onPointerMove, { passive: true });
        window.addEventListener('pointerup', onPointerUp);
        window.addEventListener('pointercancel', onPointerUp);
        window.addEventListener('resize', onWindowResize);
        window.addEventListener('popstate', onRouteSignal);
        window.addEventListener(ROUTE_BRIDGE_EVENT, onRouteSignal);
      }
      sync();
    },

    sync,

    destroy() {
      clearNativeRetries();
      if (started) {
        doc.removeEventListener('click', onDocumentClickCapture, true);
        doc.removeEventListener('wheel', onNativeWheelCapture, true);
        doc.removeEventListener('dblclick', onNativeDblClickCapture, true);
        doc.removeEventListener('pointerdown', onNativePointerDownCapture, true);
        doc.removeEventListener('dragstart', onDragStartCapture, true);
        doc.removeEventListener('keydown', onKeyDownCapture, true);
        doc.removeEventListener('load', onImageLoadCapture, true);
        doc.removeEventListener('transitionend', onTransitionEndCapture, true);
        window.removeEventListener('pointermove', onPointerMove);
        window.removeEventListener('pointerup', onPointerUp);
        window.removeEventListener('pointercancel', onPointerUp);
        window.removeEventListener('resize', onWindowResize);
        window.removeEventListener('popstate', onRouteSignal);
        window.removeEventListener(ROUTE_BRIDGE_EVENT, onRouteSignal);
        started = false;
      }
      closeModal();
      releaseNativeImage();
      removeNativeRail();
    },
  };
}
