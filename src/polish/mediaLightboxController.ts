import { isMessagesRoute, isMessengerMediaRoute } from '../core/routeGuard';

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
const ZOOM_STEP = 0.4;

const VIDEO_OR_STICKER_LABEL_RX =
  /(phát video|play video|\bvideo\b|\bgif\b|nhãn dán|sticker|biểu tượng cảm xúc|emoji|ảnh đại diện|profile picture)/i;

function isElementVisible(el: HTMLElement): boolean {
  if (!el.isConnected) return false;
  const style = window.getComputedStyle(el);
  return style.display !== 'none' && style.visibility !== 'hidden' && style.opacity !== '0';
}

function getClickableTrigger(img: HTMLImageElement, main: HTMLElement): HTMLElement {
  const link = img.closest<HTMLElement>('a[href]');
  if (link && main.contains(link)) return link;
  const btn = img.closest<HTMLElement>('[role="button"], button');
  if (btn && main.contains(btn)) return btn;
  return img;
}

function isExternalLinkHref(href: string): boolean {
  const trimmed = href.trim();
  if (!trimmed || trimmed === '#' || trimmed.startsWith('javascript:')) return false;
  if (trimmed.startsWith('/messenger_media') || trimmed.startsWith('/messages') || trimmed.startsWith('/photo')) {
    return false;
  }
  try {
    const parsed = new URL(trimmed, window.location.origin);
    const p = parsed.pathname;
    if (
      parsed.hostname.endsWith('facebook.com') &&
      (p.startsWith('/messenger_media') || p.startsWith('/messages') || p.startsWith('/photo'))
    ) {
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

  // Check if any immediate sibling or child inside the trigger explicitly labels a video/GIF player
  const labeled = trigger.querySelector<HTMLElement>('[aria-label]');
  if (labeled) {
    const subLabel = (labeled.getAttribute('aria-label') ?? '').trim();
    if (subLabel && /(phát video|play video|\bvideo\b|\bgif\b)/i.test(subLabel)) {
      return true;
    }
  }
  return false;
}

export function isChatPhotoImage(img: HTMLImageElement, main: HTMLElement): boolean {
  if (!main.contains(img) || !isElementVisible(img)) return false;

  // Exclude left nav, top banner, right sidebar, chat header, menus, dialogs, and composer
  if (
    img.closest(
      `#${LIGHTBOX_MODAL_ID}, [role="navigation"], [role="banner"], [data-mui-right-sidebar="true"], [data-mui-chat-header="true"], [role="menu"], [role="dialog"], [role="textbox"], [aria-hidden="true"]`,
    )
  ) {
    return false;
  }

  const src = img.currentSrc || img.src || '';
  if (!src || src.startsWith('data:image/svg')) return false;
  if (/\/emoji\.php\/|images\/emoji|static\.xx\.fbcdn\.net\/rsrc/i.test(src)) return false;

  const alt = (img.getAttribute('alt') ?? '').trim();
  if (alt && VIDEO_OR_STICKER_LABEL_RX.test(alt)) return false;

  const trigger = getClickableTrigger(img, main);
  if (isInteractiveMediaContainerVideo(trigger)) return false;

  // Exclude external link preview cards (e.g. YouTube / article preview thumbnails)
  const link = img.closest<HTMLAnchorElement>('a[href]');
  if (link && main.contains(link)) {
    const rawHref = link.getAttribute('href') ?? '';
    if (isExternalLinkHref(rawHref)) return false;
  }

  // Must live inside a message row, message stream, or clickable media wrapper inside [role="main"]
  // (covers regular chats, E2EE chats, and Community Channels while rejecting full-pane theme wallpapers!)
  const inMessageArea =
    Boolean(
      img.closest('[role="row"], [role="grid"], [role="log"], [data-mui-msg-stream="true"]'),
    ) || Boolean(img.closest('a[href*="/messenger_media"], [role="button"]'));
  if (!inMessageArea) return false;

  const style = window.getComputedStyle(img);
  const rect = img.getBoundingClientRect();
  if (rect.width > 0 && rect.height > 0) {
    if (rect.width < 96 || rect.height < 96) return false;
    const mainRect = main.getBoundingClientRect();
    if (
      mainRect.width > 0 &&
      mainRect.height > 0 &&
      rect.width >= mainRect.width * 0.88 &&
      rect.height >= mainRect.height * 0.82 &&
      style.objectFit === 'cover'
    ) {
      return false;
    }
    // Reject circular avatars even if upscaled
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
    // JSDOM / unmeasured layout fallback
    const wAttr = Number(img.getAttribute('width') ?? 0);
    const hAttr = Number(img.getAttribute('height') ?? 0);
    if ((wAttr > 0 && wAttr < 96) || (hAttr > 0 && hAttr < 96)) return false;
  }

  return true;
}

export function collectThreadChatPhotos(doc: Document): ChatPhotoEntry[] {
  const main = doc.querySelector<HTMLElement>('[role="main"]');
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
  const main = doc.querySelector<HTMLElement>('[role="main"]');
  if (!main || !main.contains(target)) return null;

  // Ignore hover action buttons beside a photo (reply, react, forward, 3-dots)
  const directBtn = target.closest<HTMLElement>('button, [role="button"]');
  if (directBtn && !directBtn.querySelector('img')) {
    return null;
  }

  // 1. Direct click on <img>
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

  // 2. Click on wrapper <a> / [role="button"] / overlay div containing a chat photo <img>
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
      (clientX >= r.left - 4 && clientX <= r.right + 4 && clientY >= r.top - 4 && clientY <= r.bottom + 4)
    ) {
      return { img: only, src: only.currentSrc || only.src, triggerEl: getClickableTrigger(only, main) };
    }
    return null;
  }

  // Multiple photos in one message album grid -> match exact photo under cursor
  for (const img of imgs) {
    const r = img.getBoundingClientRect();
    if (
      r.width > 0 &&
      r.height > 0 &&
      clientX >= r.left &&
      clientX <= r.right &&
      clientY >= r.top &&
      clientY <= r.bottom
    ) {
      return { img, src: img.currentSrc || img.src, triggerEl: getClickableTrigger(img, main) };
    }
  }
  return null;
}

async function copyImageToClipboard(imgEl: HTMLImageElement, src: string): Promise<boolean> {
  if (typeof navigator === 'undefined' || !navigator.clipboard?.write || typeof ClipboardItem === 'undefined') {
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
    // Tainted canvas fallback -> fetch blob directly (works for blob: and CORS-enabled CDN images)
  }

  try {
    const resp = await fetch(src);
    const rawBlob = await resp.blob();
    const mime = rawBlob.type === 'image/png' ? 'image/png' : rawBlob.type || 'image/png';
    if (mime === 'image/png') {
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

async function downloadImage(doc: Document, src: string): Promise<void> {
  const filename = `messenger-photo-${Date.now()}.png`;
  const triggerAnchor = (href: string): void => {
    const a = doc.createElement('a');
    a.href = href;
    a.download = filename;
    a.rel = 'noopener noreferrer';
    a.style.display = 'none';
    doc.body?.appendChild(a);
    a.click();
    a.remove();
  };

  if (src.startsWith('blob:') || src.startsWith('data:')) {
    triggerAnchor(src);
    return;
  }

  try {
    const resp = await fetch(src);
    const blob = await resp.blob();
    const objectUrl = URL.createObjectURL(blob);
    triggerAnchor(objectUrl);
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
  let isOpen = false;
  let bypassNextNativeClick = false;
  let photos: ChatPhotoEntry[] = [];
  let currentIndex = 0;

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

  let modalEl: HTMLDivElement | null = null;
  let imgEl: HTMLImageElement | null = null;
  let counterEl: HTMLSpanElement | null = null;
  let zoomLabelEl: HTMLSpanElement | null = null;
  let resetBtnEl: HTMLButtonElement | null = null;
  let prevBtnEl: HTMLButtonElement | null = null;
  let nextBtnEl: HTMLButtonElement | null = null;
  let copyBtnEl: HTMLButtonElement | null = null;
  let copyTimer: ReturnType<typeof setTimeout> | null = null;
  let openPathname = '';

  const clampPan = (nx: number, ny: number, targetScale: number): { x: number; y: number } => {
    if (targetScale <= 1) return { x: 0, y: 0 };
    const vw = doc.documentElement?.clientWidth || window.innerWidth || 1280;
    const vh = doc.documentElement?.clientHeight || window.innerHeight || 800;
    const maxPanX = Math.round(vw * 0.55 * targetScale);
    const maxPanY = Math.round(vh * 0.55 * targetScale);
    return {
      x: Math.min(maxPanX, Math.max(-maxPanX, Math.round(nx))),
      y: Math.min(maxPanY, Math.max(-maxPanY, Math.round(ny))),
    };
  };

  const updateToolbarState = (): void => {
    if (zoomLabelEl) {
      zoomLabelEl.textContent = `${Math.round(scale * 100)}%`;
    }
    if (resetBtnEl) {
      const modified = scale !== 1 || rotation % 360 !== 0 || panX !== 0 || panY !== 0;
      resetBtnEl.disabled = !modified;
    }
    if (counterEl) {
      counterEl.textContent = photos.length > 1 ? `${currentIndex + 1} / ${photos.length}` : '';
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
    if (!imgEl) return;
    imgEl.style.transition =
      animate && !dragging ? 'transform 170ms cubic-bezier(0.22, 1, 0.36, 1)' : 'none';
    imgEl.style.transform = `translate3d(${panX}px, ${panY}px, 0) scale(${scale}) rotate(${rotation}deg)`;
    imgEl.setAttribute('data-zoomed', scale > 1 ? 'true' : 'false');
    imgEl.setAttribute('data-dragging', dragging ? 'true' : 'false');
    updateToolbarState();
  };

  const resetTransform = (animate = true): void => {
    scale = 1;
    rotation = 0;
    panX = 0;
    panY = 0;
    dragging = false;
    applyTransform(animate);
  };

  const setZoom = (
    rawScale: number,
    animate = true,
    focalClientX?: number,
    focalClientY?: number,
  ): void => {
    const prevScale = scale;
    const clamped = Math.min(MAX_SCALE, Math.max(MIN_SCALE, Math.round(rawScale * 100) / 100));
    const nextScale = clamped < 1.03 ? 1 : clamped;

    let nextPanX = panX;
    let nextPanY = panY;
    if (nextScale <= 1) {
      nextPanX = 0;
      nextPanY = 0;
    } else if (
      typeof focalClientX === 'number' &&
      typeof focalClientY === 'number' &&
      prevScale > 0 &&
      nextScale !== prevScale
    ) {
      const vw = doc.documentElement?.clientWidth || window.innerWidth || 1280;
      const vh = doc.documentElement?.clientHeight || window.innerHeight || 800;
      const dx = focalClientX - vw / 2;
      const dy = focalClientY - vh / 2;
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

  const showPhotoAt = (index: number): void => {
    if (photos.length === 0) return;
    currentIndex = Math.min(photos.length - 1, Math.max(0, index));
    const entry = photos[currentIndex];
    if (imgEl && entry) {
      imgEl.src = entry.src;
      imgEl.alt = entry.img.alt || 'Chat image';
    }
    resetTransform(false);
  };

  const closeModal = (): void => {
    if (copyTimer !== null) {
      clearTimeout(copyTimer);
      copyTimer = null;
    }
    modalEl?.remove();
    modalEl = null;
    imgEl = null;
    counterEl = null;
    zoomLabelEl = null;
    resetBtnEl = null;
    prevBtnEl = null;
    nextBtnEl = null;
    copyBtnEl = null;
    doc.getElementById(LIGHTBOX_MODAL_ID)?.remove();
    isOpen = false;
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
    if (!imgEl || !entry) return;
    void copyImageToClipboard(imgEl, entry.src).then((ok) => {
      if (!copyBtnEl) return;
      copyBtnEl.textContent = ok ? 'Copied' : 'Copy';
      if (copyTimer !== null) clearTimeout(copyTimer);
      copyTimer = setTimeout(() => {
        copyTimer = null;
        if (copyBtnEl) copyBtnEl.textContent = 'Copy';
      }, 1300);
    });
  };

  const createActionBtn = (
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

  const openModal = (entry: ChatPhotoEntry): void => {
    closeModal();
    const collected = collectThreadChatPhotos(doc);
    let idx = collected.findIndex((c) => c.img === entry.img);
    if (idx === -1) {
      photos = [entry];
      idx = 0;
    } else {
      photos = collected;
    }
    currentIndex = idx;
    openPathname = window.location.pathname;
    isOpen = true;

    const modal = doc.createElement('div');
    modal.id = LIGHTBOX_MODAL_ID;
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.setAttribute('aria-label', 'Image viewer');

    // Top bar: photo counter on left, actions (Copy, Download, Open in Facebook, Close) on right
    const topBar = doc.createElement('div');
    topBar.className = 'mui-lb-topbar';

    const counter = doc.createElement('span');
    counter.className = 'mui-lb-counter';

    const actions = doc.createElement('div');
    actions.className = 'mui-lb-actions';

    const copyBtn = createActionBtn('Copy image', 'Copy', 'Copy image (C)', 'mui-lb-pill-btn', handleCopy);
    const dlBtn = createActionBtn(
      'Download image',
      'Download',
      'Download image',
      'mui-lb-pill-btn',
      () => {
        const curr = photos[currentIndex];
        if (curr) void downloadImage(doc, curr.src);
      },
    );
    const fbBtn = createActionBtn(
      'Open in Facebook viewer',
      'Facebook',
      'Open in Facebook native viewer',
      'mui-lb-pill-btn',
      openNativeFacebookViewer,
    );
    const closeBtn = createActionBtn(
      'Close viewer',
      '×',
      'Close (Esc)',
      'mui-lb-icon-btn mui-lb-close',
      closeModal,
    );

    actions.append(copyBtn, dlBtn, fbBtn, closeBtn);
    topBar.append(counter, actions);

    // Stage holding the displayed photo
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

    stage.addEventListener('wheel', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const factor = 1 - e.deltaY * 0.002;
      setZoom(scale * factor, false, e.clientX, e.clientY);
    }, { passive: false });

    stage.addEventListener('click', (e) => {
      if (dragMoved) {
        dragMoved = false;
        return;
      }
      if (e.target === stage) {
        closeModal();
      }
    });

    // Prev / Next navigation arrows
    const prevBtn = createActionBtn(
      'Previous photo',
      '‹',
      'Previous photo (←)',
      'mui-lb-nav-btn mui-lb-prev',
      () => showPhotoAt(currentIndex - 1),
    );
    const nextBtn = createActionBtn(
      'Next photo',
      '›',
      'Next photo (→)',
      'mui-lb-nav-btn mui-lb-next',
      () => showPhotoAt(currentIndex + 1),
    );

    // Right-edge vertical zoom & rotate control column
    const rail = doc.createElement('div');
    rail.id = MEDIA_CONTROLS_ID;
    rail.setAttribute('role', 'toolbar');
    rail.setAttribute('aria-orientation', 'vertical');
    rail.setAttribute('aria-label', 'Media lightbox controls');

    const zoomInBtn = createActionBtn('Zoom in', '+', 'Zoom in (+)', 'mui-ml-btn', () =>
      setZoom(scale + ZOOM_STEP),
    );
    const zoomLabel = doc.createElement('span');
    zoomLabel.className = 'mui-ml-zoom';
    zoomLabel.textContent = '100%';
    const zoomOutBtn = createActionBtn('Zoom out', '−', 'Zoom out (-)', 'mui-ml-btn', () =>
      setZoom(scale - ZOOM_STEP),
    );

    const sep1 = doc.createElement('span');
    sep1.className = 'mui-ml-sep';
    sep1.setAttribute('aria-hidden', 'true');

    const rotRightBtn = createActionBtn(
      'Rotate right 90 degrees',
      '⟳',
      'Rotate right (R)',
      'mui-ml-btn',
      () => rotateBy(90),
    );
    const rotLeftBtn = createActionBtn(
      'Rotate left 90 degrees',
      '⟲',
      'Rotate left (Shift+R)',
      'mui-ml-btn',
      () => rotateBy(-90),
    );

    const sep2 = doc.createElement('span');
    sep2.className = 'mui-ml-sep';
    sep2.setAttribute('aria-hidden', 'true');

    const resetBtn = createActionBtn(
      'Reset image view',
      'Reset',
      'Reset (0)',
      'mui-ml-btn mui-ml-reset',
      () => resetTransform(true),
    );

    rail.append(zoomInBtn, zoomLabel, zoomOutBtn, sep1, rotRightBtn, rotLeftBtn, sep2, resetBtn);

    modal.append(stage, topBar, prevBtn, nextBtn, rail);
    (doc.body ?? doc.documentElement)?.appendChild(modal);

    modalEl = modal;
    imgEl = img;
    counterEl = counter;
    zoomLabelEl = zoomLabel;
    resetBtnEl = resetBtn;
    prevBtnEl = prevBtn;
    nextBtnEl = nextBtn;
    copyBtnEl = copyBtn;

    showPhotoAt(currentIndex);
  };

  const onDocumentClickCapture = (event: MouseEvent): void => {
    if (!options.isEnabled() || bypassNextNativeClick || isOpen) return;
    if (event.button !== 0) return;
    // Shift+Click / Cmd+Click / Ctrl+Click bypasses custom lightbox to open Facebook's native viewer
    if (event.shiftKey || event.metaKey || event.ctrlKey || event.altKey) return;
    if (!isMessagesRoute(window.location.pathname) || isMessengerMediaRoute(window.location.pathname)) {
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

  const onPointerMove = (event: PointerEvent): void => {
    if (!dragging || !isOpen) return;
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

  const onPointerUp = (): void => {
    if (!dragging) return;
    dragging = false;
    applyTransform(false);
  };

  const onKeyDownCapture = (event: KeyboardEvent): void => {
    if (!isOpen) return;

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
      showPhotoAt(currentIndex - 1);
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      event.stopPropagation();
      showPhotoAt(currentIndex + 1);
    } else if (event.key === 'r' || event.key === 'R') {
      event.preventDefault();
      event.stopPropagation();
      rotateBy(event.shiftKey ? -90 : 90);
    } else if (event.key === '+' || event.key === '=') {
      event.preventDefault();
      event.stopPropagation();
      setZoom(scale + ZOOM_STEP);
    } else if (event.key === '-' || event.key === '_') {
      event.preventDefault();
      event.stopPropagation();
      setZoom(scale - ZOOM_STEP);
    } else if (event.key === '0') {
      event.preventDefault();
      event.stopPropagation();
      resetTransform(true);
    } else if (event.key === 'c' || event.key === 'C') {
      event.preventDefault();
      event.stopPropagation();
      handleCopy();
    }
  };

  const sync = (): void => {
    if (!options.isEnabled() || !isMessagesRoute(window.location.pathname)) {
      if (isOpen) closeModal();
      return;
    }
    if (isOpen && openPathname && window.location.pathname !== openPathname) {
      closeModal();
    }
  };

  return {
    start() {
      if (!started) {
        started = true;
        doc.addEventListener('click', onDocumentClickCapture, true);
        doc.addEventListener('keydown', onKeyDownCapture, true);
        window.addEventListener('pointermove', onPointerMove, { passive: true });
        window.addEventListener('pointerup', onPointerUp);
        window.addEventListener('pointercancel', onPointerUp);
      }
      sync();
    },

    sync,

    destroy() {
      if (started) {
        doc.removeEventListener('click', onDocumentClickCapture, true);
        doc.removeEventListener('keydown', onKeyDownCapture, true);
        window.removeEventListener('pointermove', onPointerMove);
        window.removeEventListener('pointerup', onPointerUp);
        window.removeEventListener('pointercancel', onPointerUp);
        started = false;
      }
      closeModal();
    },
  };
}
