import { isMessengerMediaRoute, ROUTE_BRIDGE_EVENT } from '../core/routeGuard';

export interface MediaLightboxOptions {
  isEnabled: () => boolean;
}

export interface MediaLightboxController {
  start: () => void;
  sync: () => void;
  destroy: () => void;
}

export const MEDIA_CONTROLS_ID = 'mui-media-controls';
const MIN_SCALE = 1;
const MAX_SCALE = 4;
const ZOOM_STEP = 0.35;

function isEditableElement(node: EventTarget | Element | null): boolean {
  if (!(node instanceof HTMLElement)) return false;
  const tag = node.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (node.isContentEditable || node.getAttribute('contenteditable') === 'true') return true;
  return Boolean(node.closest('[contenteditable="true"], [role="textbox"], [role="combobox"]'));
}

export function findLightboxImage(doc: Document): HTMLImageElement | null {
  if (!isMessengerMediaRoute(window.location.pathname)) return null;

  // Don't attach image zoom controls when the lightbox is playing a video
  const videos = Array.from(doc.querySelectorAll<HTMLVideoElement>('video'));
  for (const video of videos) {
    if (video.closest('[role="navigation"], [role="banner"], [data-mui-right-sidebar="true"]')) {
      continue;
    }
    const vr = video.getBoundingClientRect();
    if (vr.width >= 160 && vr.height >= 120) {
      return null;
    }
  }

  const viewportH = doc.documentElement?.clientHeight || window.innerHeight || 800;
  const imgs = Array.from(doc.querySelectorAll<HTMLImageElement>('img'));

  let bestMeasured: { img: HTMLImageElement; area: number } | null = null;
  let bestFallback: HTMLImageElement | null = null;

  for (const img of imgs) {
    if (
      img.closest(
        `[role="navigation"], [role="banner"], [data-mui-right-sidebar="true"], #${MEDIA_CONTROLS_ID}`,
      )
    ) {
      continue;
    }

    const style = window.getComputedStyle(img);
    if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') {
      continue;
    }

    const rect = img.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      // Skip small avatars & bottom filmstrip thumbnails
      if (rect.width < 120 || rect.height < 120) continue;
      if (rect.top > viewportH * 0.82 && rect.height < 140) continue;
      const area = rect.width * rect.height;
      if (!bestMeasured || area > bestMeasured.area) {
        bestMeasured = { img, area };
      }
      continue;
    }

    // JSDOM / unmeasured layout fallback
    if (
      !bestFallback &&
      (img.getAttribute('data-visualcompletion') === 'media-vc-image' ||
        img.closest('[role="dialog"], [role="main"]') ||
        Number(img.getAttribute('width') ?? 0) >= 120)
    ) {
      bestFallback = img;
    }
  }

  return bestMeasured?.img ?? bestFallback;
}

export function createMediaLightboxController(
  doc: Document,
  options: MediaLightboxOptions,
): MediaLightboxController {
  let started = false;
  let activeImg: HTMLImageElement | null = null;
  let lastImgSrc = '';
  let lastSearch = '';
  let scale = 1;
  let rotation = 0;
  let panX = 0;
  let panY = 0;
  let dragging = false;
  let dragStartX = 0;
  let dragStartY = 0;
  let dragOriginPanX = 0;
  let dragOriginPanY = 0;

  let barEl: HTMLDivElement | null = null;
  let zoomLabelEl: HTMLSpanElement | null = null;
  let resetBtnEl: HTMLButtonElement | null = null;

  const clampPan = (nx: number, ny: number, targetScale: number): { x: number; y: number } => {
    if (targetScale <= 1) return { x: 0, y: 0 };
    const viewportW = doc.documentElement?.clientWidth || window.innerWidth || 1280;
    const viewportH = doc.documentElement?.clientHeight || window.innerHeight || 800;
    const maxPanX = Math.round(viewportW * 0.45 * targetScale);
    const maxPanY = Math.round(viewportH * 0.45 * targetScale);
    return {
      x: Math.min(maxPanX, Math.max(-maxPanX, Math.round(nx))),
      y: Math.min(maxPanY, Math.max(-maxPanY, Math.round(ny))),
    };
  };

  const updateToolbarDisplay = (): void => {
    if (zoomLabelEl) {
      zoomLabelEl.textContent = `${Math.round(scale * 100)}%`;
    }
    if (resetBtnEl) {
      const isModified = scale !== 1 || rotation % 360 !== 0 || panX !== 0 || panY !== 0;
      resetBtnEl.disabled = !isModified;
    }
  };

  const applyTransform = (animate = true): void => {
    if (!activeImg) return;
    const normalizedRot = ((rotation % 360) + 360) % 360;
    const isIdentity = scale === 1 && normalizedRot === 0 && panX === 0 && panY === 0;

    if (isIdentity) {
      activeImg.style.removeProperty('transform');
      activeImg.style.removeProperty('transition');
      activeImg.setAttribute('data-mui-lightbox-zoomed', 'false');
    } else {
      activeImg.style.transition = animate && !dragging ? 'transform 160ms cubic-bezier(0.22, 1, 0.36, 1)' : 'none';
      activeImg.style.transform = `translate(${panX}px, ${panY}px) scale(${scale}) rotate(${rotation}deg)`;
      activeImg.setAttribute('data-mui-lightbox-zoomed', scale > 1 ? 'true' : 'false');
    }
    updateToolbarDisplay();
  };

  const resetTransform = (animate = true): void => {
    scale = 1;
    rotation = 0;
    panX = 0;
    panY = 0;
    dragging = false;
    activeImg?.removeAttribute('data-mui-lightbox-dragging');
    applyTransform(animate);
  };

  const setZoom = (rawScale: number, animate = true): void => {
    const clamped = Math.min(MAX_SCALE, Math.max(MIN_SCALE, Math.round(rawScale * 100) / 100));
    scale = clamped < 1.03 ? 1 : clamped;
    const clampedPan = clampPan(panX, panY, scale);
    panX = clampedPan.x;
    panY = clampedPan.y;
    applyTransform(animate);
  };

  const rotateBy = (deltaDeg: number): void => {
    rotation += deltaDeg;
    applyTransform(true);
  };

  const releaseActiveImage = (): void => {
    if (!activeImg) return;
    activeImg.style.removeProperty('transform');
    activeImg.style.removeProperty('transition');
    activeImg.removeAttribute('data-mui-lightbox-img');
    activeImg.removeAttribute('data-mui-lightbox-zoomed');
    activeImg.removeAttribute('data-mui-lightbox-dragging');
    activeImg = null;
    lastImgSrc = '';
    dragging = false;
    scale = 1;
    rotation = 0;
    panX = 0;
    panY = 0;
  };

  const removeToolbar = (): void => {
    barEl?.remove();
    barEl = null;
    zoomLabelEl = null;
    resetBtnEl = null;
    doc.getElementById(MEDIA_CONTROLS_ID)?.remove();
  };

  const createBtn = (
    label: string,
    text: string,
    title: string,
    onClick: () => void,
  ): HTMLButtonElement => {
    const btn = doc.createElement('button');
    btn.type = 'button';
    btn.className = 'mui-ml-btn';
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

  const ensureToolbar = (): void => {
    if (barEl && barEl.isConnected) {
      updateToolbarDisplay();
      return;
    }

    removeToolbar();
    const bar = doc.createElement('div');
    bar.id = MEDIA_CONTROLS_ID;
    bar.setAttribute('role', 'toolbar');
    bar.setAttribute('aria-label', 'Media lightbox controls');

    const zoomOutBtn = createBtn('Zoom out', '−', 'Zoom out (-)', () => setZoom(scale - ZOOM_STEP));
    const zoomLabel = doc.createElement('span');
    zoomLabel.className = 'mui-ml-zoom';
    zoomLabel.textContent = '100%';
    const zoomInBtn = createBtn('Zoom in', '+', 'Zoom in (+)', () => setZoom(scale + ZOOM_STEP));

    const div1 = doc.createElement('span');
    div1.className = 'mui-ml-sep';
    div1.setAttribute('aria-hidden', 'true');

    const rotLeftBtn = createBtn('Rotate left 90 degrees', '⟲', 'Rotate left (Shift+R)', () =>
      rotateBy(-90),
    );
    const rotRightBtn = createBtn('Rotate right 90 degrees', '⟳', 'Rotate right (R)', () =>
      rotateBy(90),
    );

    const div2 = doc.createElement('span');
    div2.className = 'mui-ml-sep';
    div2.setAttribute('aria-hidden', 'true');

    const resetBtn = createBtn('Reset image view', 'Reset', 'Reset (0)', () => resetTransform(true));
    resetBtn.classList.add('mui-ml-reset');

    bar.append(zoomOutBtn, zoomLabel, zoomInBtn, div1, rotLeftBtn, rotRightBtn, div2, resetBtn);
    (doc.body ?? doc.documentElement)?.appendChild(bar);

    barEl = bar;
    zoomLabelEl = zoomLabel;
    resetBtnEl = resetBtn;
    updateToolbarDisplay();
  };

  const onWheel = (event: WheelEvent): void => {
    if (!options.isEnabled() || !activeImg || !activeImg.isConnected) return;
    if (!isMessengerMediaRoute(window.location.pathname)) return;
    const target = event.target instanceof Element ? event.target : null;
    if (!target) return;
    if (
      target.closest(
        `#${MEDIA_CONTROLS_ID}, button, [role="button"], [role="navigation"], [role="menu"]`,
      )
    ) {
      return;
    }
    const isOverMedia =
      target === activeImg ||
      activeImg.contains(target) ||
      Boolean(activeImg.parentElement?.contains(target));
    if (!isOverMedia) return;

    event.preventDefault();
    event.stopPropagation();
    const factor = 1 - event.deltaY * 0.0018;
    setZoom(scale * factor, false);
  };

  const onDblClick = (event: MouseEvent): void => {
    if (!options.isEnabled() || !activeImg || !activeImg.isConnected) return;
    if (!isMessengerMediaRoute(window.location.pathname)) return;
    if (event.target !== activeImg) return;
    event.preventDefault();
    event.stopPropagation();
    setZoom(scale > 1.05 ? 1 : 2, true);
  };

  const onPointerDown = (event: PointerEvent): void => {
    if (!options.isEnabled() || !activeImg || !activeImg.isConnected) return;
    if (event.button !== 0 || scale <= 1) return;
    if (event.target !== activeImg) return;
    event.preventDefault();
    dragging = true;
    dragStartX = event.clientX;
    dragStartY = event.clientY;
    dragOriginPanX = panX;
    dragOriginPanY = panY;
    activeImg.setAttribute('data-mui-lightbox-dragging', 'true');
  };

  const onPointerMove = (event: PointerEvent): void => {
    if (!dragging || !activeImg) return;
    const next = clampPan(
      dragOriginPanX + (event.clientX - dragStartX),
      dragOriginPanY + (event.clientY - dragStartY),
      scale,
    );
    panX = next.x;
    panY = next.y;
    applyTransform(false);
  };

  const onPointerUp = (): void => {
    if (!dragging) return;
    dragging = false;
    activeImg?.removeAttribute('data-mui-lightbox-dragging');
  };

  const onDragStart = (event: DragEvent): void => {
    if (activeImg && event.target === activeImg && scale > 1) {
      event.preventDefault();
    }
  };

  const onKeyDown = (event: KeyboardEvent): void => {
    if (!options.isEnabled() || !activeImg || !activeImg.isConnected) return;
    if (!isMessengerMediaRoute(window.location.pathname)) return;
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    if (isEditableElement(doc.activeElement) || isEditableElement(event.target)) return;

    if (event.key === 'r' || event.key === 'R') {
      event.preventDefault();
      rotateBy(event.shiftKey ? -90 : 90);
    } else if (event.key === '+' || event.key === '=') {
      event.preventDefault();
      setZoom(scale + ZOOM_STEP);
    } else if (event.key === '-' || event.key === '_') {
      event.preventDefault();
      setZoom(scale - ZOOM_STEP);
    } else if (event.key === '0') {
      event.preventDefault();
      resetTransform(true);
    }
  };

  const sync = (): void => {
    if (!options.isEnabled() || !isMessengerMediaRoute(window.location.pathname)) {
      releaseActiveImage();
      removeToolbar();
      lastSearch = '';
      return;
    }

    const found = findLightboxImage(doc);
    if (!found) {
      releaseActiveImage();
      removeToolbar();
      return;
    }

    const currentSrc = found.currentSrc || found.src || '';
    const currentSearch = window.location.search || '';
    const mediaChanged =
      found !== activeImg || currentSrc !== lastImgSrc || currentSearch !== lastSearch;

    if (found !== activeImg) {
      releaseActiveImage();
      activeImg = found;
      activeImg.setAttribute('data-mui-lightbox-img', 'true');
    }

    if (mediaChanged) {
      lastImgSrc = currentSrc;
      lastSearch = currentSearch;
      resetTransform(false);
    }

    ensureToolbar();
  };

  const onRouteSignal = (): void => {
    sync();
  };

  return {
    start() {
      if (!started) {
        started = true;
        doc.addEventListener('wheel', onWheel, { capture: true, passive: false });
        doc.addEventListener('dblclick', onDblClick, true);
        doc.addEventListener('pointerdown', onPointerDown, true);
        window.addEventListener('pointermove', onPointerMove, { passive: true });
        window.addEventListener('pointerup', onPointerUp);
        window.addEventListener('pointercancel', onPointerUp);
        doc.addEventListener('dragstart', onDragStart, true);
        doc.addEventListener('keydown', onKeyDown, true);
        window.addEventListener('popstate', onRouteSignal);
        window.addEventListener(ROUTE_BRIDGE_EVENT, onRouteSignal);
      }
      sync();
    },

    sync,

    destroy() {
      if (started) {
        doc.removeEventListener('wheel', onWheel, true);
        doc.removeEventListener('dblclick', onDblClick, true);
        doc.removeEventListener('pointerdown', onPointerDown, true);
        window.removeEventListener('pointermove', onPointerMove);
        window.removeEventListener('pointerup', onPointerUp);
        window.removeEventListener('pointercancel', onPointerUp);
        doc.removeEventListener('dragstart', onDragStart, true);
        doc.removeEventListener('keydown', onKeyDown, true);
        window.removeEventListener('popstate', onRouteSignal);
        window.removeEventListener(ROUTE_BRIDGE_EVENT, onRouteSignal);
        started = false;
      }
      releaseActiveImage();
      removeToolbar();
    },
  };
}
