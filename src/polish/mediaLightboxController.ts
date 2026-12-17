import { isMessagesRoute, isMessengerMediaRoute, ROUTE_BRIDGE_EVENT } from '../core/routeGuard';

export interface MediaLightboxOptions {
  isEnabled: () => boolean;
}

export interface MediaLightboxController {
  start: () => void;
  sync: () => void;
  destroy: () => void;
}

export interface LightboxDetection {
  img: HTMLImageElement;
  root: HTMLElement | null;
}

export const MEDIA_CONTROLS_ID = 'mui-media-controls';
const MIN_SCALE = 1;
const MAX_SCALE = 4;
const ZOOM_STEP = 0.35;

const LIGHTBOX_ACTION_RX =
  /(tải xuống|lưu|download|save|chuyển tiếp|forward|chia sẻ|share|đóng|close|tiếp|trước|next|previous|phóng to|thu nhỏ|zoom)/i;

function isEditableElement(node: EventTarget | Element | null): boolean {
  if (!(node instanceof HTMLElement)) return false;
  const tag = node.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (node.isContentEditable || node.getAttribute('contenteditable') === 'true') return true;
  return Boolean(node.closest('[contenteditable="true"], [role="textbox"], [role="combobox"]'));
}

function isElementVisible(el: HTMLElement): boolean {
  if (!el.isConnected) return false;
  const style = window.getComputedStyle(el);
  return style.display !== 'none' && style.visibility !== 'hidden' && style.opacity !== '0';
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

function hasVisibleVideoInScope(scope: ParentNode): boolean {
  const videos = Array.from(scope.querySelectorAll<HTMLVideoElement>('video'));
  for (const video of videos) {
    if (
      video.closest(
        `[role="navigation"], [role="banner"], [data-mui-right-sidebar="true"], [role="grid"], [role="row"], #${MEDIA_CONTROLS_ID}`,
      )
    ) {
      continue;
    }
    if (!isElementVisible(video)) continue;
    const vr = video.getBoundingClientRect();
    if (vr.width >= 160 && vr.height >= 120) {
      return true;
    }
  }
  return false;
}

function hasLightboxActionButton(container: HTMLElement): boolean {
  const btns = Array.from(
    container.querySelectorAll<HTMLElement>('button, [role="button"], a[download]'),
  );
  for (const btn of btns) {
    if (btn.hasAttribute('download')) return true;
    const label = (btn.getAttribute('aria-label') ?? btn.getAttribute('title') ?? '').trim();
    if (label && LIGHTBOX_ACTION_RX.test(label)) {
      return true;
    }
  }
  return false;
}

function isFullViewportCoverBackdrop(
  img: HTMLImageElement,
  rect: DOMRect,
  vw: number,
  vh: number,
): boolean {
  const style = window.getComputedStyle(img);
  if (rect.width >= vw * 0.94 && rect.height >= vh * 0.94 && style.objectFit === 'cover') {
    return true;
  }
  if (rect.width >= vw * 0.96 && rect.height >= vh * 0.96 && style.pointerEvents === 'none') {
    return true;
  }
  return false;
}

function isValidForegroundLightboxImage(
  img: HTMLImageElement,
  vw: number,
  vh: number,
  stopBlurAt: HTMLElement | null,
): boolean {
  if (
    img.closest(
      `[role="navigation"], [role="banner"], [data-mui-right-sidebar="true"], [role="grid"], [role="row"], #${MEDIA_CONTROLS_ID}`,
    )
  ) {
    return false;
  }
  if (!isElementVisible(img)) return false;
  if (img.closest('[aria-hidden="true"]')) return false;
  if (hasBlurFilterInChain(img, stopBlurAt)) return false;

  const src = img.currentSrc || img.src || '';
  if (src.startsWith('data:image/svg')) return false;

  const rect = img.getBoundingClientRect();
  if (rect.width > 0 && rect.height > 0) {
    if (rect.width < 120 || rect.height < 120) return false;
    if (rect.top > vh * 0.78 && rect.height < 160) return false;
    if (isFullViewportCoverBackdrop(img, rect, vw, vh)) return false;
    return true;
  }

  return (
    img.getAttribute('data-visualcompletion') === 'media-vc-image' ||
    Number(img.getAttribute('width') ?? 0) >= 120
  );
}

function findOverlayAncestorForImage(
  doc: Document,
  img: HTMLImageElement,
  vw: number,
  vh: number,
): HTMLElement | null {
  const dialog = img.closest<HTMLElement>('[role="dialog"]');
  if (dialog && !dialog.closest('[role="navigation"], [role="banner"]')) {
    return dialog;
  }

  let curr: HTMLElement | null = img.parentElement;
  let best: HTMLElement | null = null;
  while (curr && curr !== doc.body && curr !== doc.documentElement) {
    if (curr.id && curr.id.startsWith('mount_0_0')) break;
    if (curr.getAttribute('role') === 'main') break;
    const style = window.getComputedStyle(curr);
    const cr = curr.getBoundingClientRect();
    const coversViewport = cr.width >= vw * 0.65 && cr.height >= vh * 0.55;
    if (style.position === 'fixed' || coversViewport) {
      best = curr;
      if (style.position === 'fixed') break;
    }
    curr = curr.parentElement;
  }
  return best;
}

/**
 * Primary browser hit-test detector: works on /messages/e2ee/t/*, /messages/t/*, AND /messenger_media*
 * regardless of whether Facebook uses role="dialog", blob: URLs, localized labels, or nested roles.
 */
function detectLightboxViaHitTest(
  doc: Document,
  vw: number,
  vh: number,
  onMediaRoute: boolean,
): LightboxDetection | null {
  if (typeof doc.elementsFromPoint !== 'function') return null;

  // On /messages/* (non-/messenger_media), verify a fullscreen overlay actually covers the left sidebar
  // so normal in-chat images can NEVER falsely trigger the lightbox!
  if (!onMediaRoute) {
    const leftNav = doc.querySelector<HTMLElement>('[data-mui-left-surface="true"], [role="navigation"]');
    if (leftNav) {
      const navRect = leftNav.getBoundingClientRect();
      if (navRect.width >= 60 && navRect.height >= 200) {
        const probeX = Math.min(vw - 2, Math.max(2, Math.round(navRect.left + navRect.width / 2)));
        const probeY = Math.min(vh - 2, Math.max(2, Math.round(navRect.top + navRect.height / 2)));
        const navStack = doc.elementsFromPoint(probeX, probeY);
        const topEl = navStack[0];
        if (!topEl || leftNav.contains(topEl) || topEl === leftNav) {
          // Left sidebar is uncovered -> no fullscreen lightbox overlay is open!
          return null;
        }
      }
    }
  }

  // Probe center area of the viewport to hit the exact topmost foreground photo <img>
  const probes: Array<[number, number]> = [
    [0.5, 0.45],
    [0.5, 0.35],
    [0.5, 0.55],
    [0.4, 0.45],
    [0.6, 0.45],
  ];

  const mainEl = doc.querySelector<HTMLElement>('[role="main"]');
  const seen = new Set<HTMLImageElement>();

  for (const [rx, ry] of probes) {
    const x = Math.min(vw - 2, Math.max(2, Math.round(vw * rx)));
    const y = Math.min(vh - 2, Math.max(2, Math.round(vh * ry)));
    const stack = doc.elementsFromPoint(x, y);
    if (stack.length === 0) continue;

    // If a video sits right at the center of the overlay, do not attach image zoom controls
    for (const el of stack.slice(0, 6)) {
      if (el instanceof HTMLVideoElement && isElementVisible(el)) {
        const vr = el.getBoundingClientRect();
        if (vr.width >= 160 && vr.height >= 120) return null;
      }
    }

    for (const el of stack) {
      // Once we hit the underlying Messenger workspace [role="main"] (on non-media route), stop:
      // anything below it is background Messenger UI, NOT the lightbox!
      if (!onMediaRoute && mainEl && el === mainEl) {
        break;
      }
      if (!(el instanceof HTMLImageElement) || seen.has(el)) continue;
      seen.add(el);

      const overlayRoot = findOverlayAncestorForImage(doc, el, vw, vh);
      if (!onMediaRoute && !overlayRoot && mainEl && mainEl.contains(el)) {
        continue;
      }
      if (!isValidForegroundLightboxImage(el, vw, vh, overlayRoot)) {
        continue;
      }
      return { img: el, root: overlayRoot };
    }

    // If the foreground <img> has `pointer-events: none` (common in E2EE media viewers) or sits
    // behind a transparent gesture layer, elementsFromPoint won't list the <img> directly —
    // walk up from the topmost overlay hit element and find the foreground <img> covering (x, y)!
    const topHit = stack[0];
    if (topHit instanceof HTMLElement && (!mainEl || (topHit !== mainEl && !topHit.closest('[role="grid"], [role="row"]')))) {
      let overlayRoot: HTMLElement | null =
        topHit.closest<HTMLElement>('[role="dialog"]') ?? null;
      if (!overlayRoot) {
        let curr: HTMLElement | null = topHit;
        while (curr && curr !== doc.body && curr !== doc.documentElement) {
          if (curr.id && curr.id.startsWith('mount_0_0')) break;
          if (!onMediaRoute && mainEl && (curr === mainEl || curr.contains(mainEl))) break;
          const st = window.getComputedStyle(curr);
          const cr = curr.getBoundingClientRect();
          if (st.position === 'fixed' || (cr.width >= vw * 0.65 && cr.height >= vh * 0.55)) {
            overlayRoot = curr;
            if (st.position === 'fixed') break;
          }
          curr = curr.parentElement;
        }
      }

      if (overlayRoot && !hasVisibleVideoInScope(overlayRoot)) {
        const imgs = Array.from(overlayRoot.querySelectorAll<HTMLImageElement>('img'));
        for (const img of imgs) {
          if (seen.has(img)) continue;
          seen.add(img);
          if (!isValidForegroundLightboxImage(img, vw, vh, overlayRoot)) continue;
          const r = img.getBoundingClientRect();
          if (r.width > 0 && r.height > 0 && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) {
            return { img, root: overlayRoot };
          }
        }
      }
    }
  }

  return null;
}

function findInlineLightboxRoot(doc: Document, vw: number, vh: number): HTMLElement | null {
  // 1. Check topmost visible [role="dialog"] overlays (E2EE & personal chat media viewers)
  const dialogs = Array.from(doc.querySelectorAll<HTMLElement>('[role="dialog"]')).reverse();
  for (const dialog of dialogs) {
    if (!isElementVisible(dialog)) continue;
    if (dialog.closest('[role="navigation"], [role="banner"], [data-mui-right-sidebar="true"]')) {
      continue;
    }
    const imgs = Array.from(dialog.querySelectorAll<HTMLImageElement>('img'));
    const hasForegroundImg = imgs.some((img) => isValidForegroundLightboxImage(img, vw, vh, dialog));
    if (!hasForegroundImg) continue;

    const rect = dialog.getBoundingClientRect();
    const isLargeDialog =
      rect.width === 0 ||
      rect.height === 0 ||
      (rect.width >= vw * 0.45 && rect.height >= vh * 0.45);
    const hasMediaVc = imgs.some((img) => img.getAttribute('data-visualcompletion') === 'media-vc-image');
    const hasActions = hasLightboxActionButton(dialog);

    // Note: Facebook sometimes places role="dialog" on a thin wrapper around a position:fixed stage,
    // so if it contains both a valid large foreground photo AND lightbox actions (or media-vc-image), accept it!
    if ((isLargeDialog && (hasMediaVc || hasActions)) || (hasMediaVc && hasActions)) {
      return dialog;
    }
  }

  // 2. Fallback: fullscreen media overlay without role="dialog" (portal layer OR fixed overlay)
  const portalImgs = Array.from(doc.querySelectorAll<HTMLImageElement>('img'));
  for (const img of portalImgs) {
    if (!isValidForegroundLightboxImage(img, vw, vh, null)) continue;

    const insideMain = Boolean(img.closest('[role="main"]'));
    let curr: HTMLElement | null = img.parentElement;
    let overlayRoot: HTMLElement | null = null;
    while (curr && curr !== doc.body && curr !== doc.documentElement) {
      if (curr.id && curr.id.startsWith('mount_0_0')) break;
      if (curr.getAttribute('role') === 'main') break;
      if (!insideMain && curr.querySelector('[role="main"]')) break;
      const cr = curr.getBoundingClientRect();
      const style = window.getComputedStyle(curr);
      const isFixedFullscreen =
        style.position === 'fixed' &&
        (cr.width === 0 || (cr.width >= vw * 0.6 && cr.height >= vh * 0.55));
      const coversViewport = cr.width >= vw * 0.6 && cr.height >= vh * 0.55;

      if (insideMain) {
        if (isFixedFullscreen && hasLightboxActionButton(curr)) {
          overlayRoot = curr;
        }
      } else if (coversViewport || hasLightboxActionButton(curr)) {
        overlayRoot = curr;
      }
      curr = curr.parentElement;
    }

    if (
      overlayRoot &&
      (hasLightboxActionButton(overlayRoot) ||
        (!insideMain && img.getAttribute('data-visualcompletion') === 'media-vc-image'))
    ) {
      return overlayRoot;
    }
  }

  return null;
}

function scoreImageCandidate(
  doc: Document,
  img: HTMLImageElement,
  rect: DOMRect,
  vw: number,
  vh: number,
  allCandidateSet: Set<HTMLImageElement>,
): number {
  let score = 0;
  const style = window.getComputedStyle(img);

  if (img.getAttribute('data-visualcompletion') === 'media-vc-image') {
    score += 500;
  }
  if (!isFullViewportCoverBackdrop(img, rect, vw, vh)) {
    score += 350;
  } else {
    score -= 600;
  }
  if (style.pointerEvents !== 'none') {
    score += 100;
  }

  if (rect.width > 0 && rect.height > 0) {
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const dx = Math.abs(cx - vw / 2) / Math.max(1, vw);
    const dy = Math.abs(cy - vh / 2) / Math.max(1, vh);
    if (dx < 0.25 && dy < 0.25) {
      score += 220;
    }

    if (typeof doc.elementsFromPoint === 'function') {
      const sampleX = Math.min(vw - 2, Math.max(2, Math.round(cx)));
      const sampleY = Math.min(vh - 2, Math.max(2, Math.round(cy)));
      const stack = doc.elementsFromPoint(sampleX, sampleY);
      if (stack.length > 0) {
        const myIdx = stack.indexOf(img);
        if (myIdx !== -1) {
          let anotherCandidateAbove = false;
          for (let i = 0; i < myIdx; i++) {
            const above = stack[i];
            if (above instanceof HTMLImageElement && allCandidateSet.has(above)) {
              anotherCandidateAbove = true;
              break;
            }
          }
          if (!anotherCandidateAbove) {
            score += 1000 - Math.min(200, myIdx * 20);
          } else {
            score -= 800;
          }
        }
      }
    }

    const areaRatio = Math.min(1, (rect.width * rect.height) / Math.max(1, vw * vh));
    score += Math.round(areaRatio * 180);
  }

  return score;
}

export function detectLightbox(doc: Document): LightboxDetection | null {
  const pathname = window.location.pathname;
  if (!isMessagesRoute(pathname)) return null;

  const vw = doc.documentElement?.clientWidth || window.innerWidth || 1280;
  const vh = doc.documentElement?.clientHeight || window.innerHeight || 800;
  const onMediaRoute = isMessengerMediaRoute(pathname);

  // 1. Real browser hit-test first: directly finds the topmost foreground photo covering the viewport
  const hitResult = detectLightboxViaHitTest(doc, vw, vh, onMediaRoute);
  if (hitResult) {
    return hitResult;
  }

  // 2. DOM heuristic fallback (covers JSDOM tests & edge layouts)
  let scopeRoot: HTMLElement | null = findInlineLightboxRoot(doc, vw, vh);
  if (!onMediaRoute && !scopeRoot) {
    return null;
  }

  const searchScope: ParentNode = scopeRoot ?? doc;
  if (hasVisibleVideoInScope(searchScope)) {
    return null;
  }

  const rawImgs = Array.from(searchScope.querySelectorAll<HTMLImageElement>('img'));
  const candidates: Array<{ img: HTMLImageElement; rect: DOMRect }> = [];

  for (const img of rawImgs) {
    if (!isValidForegroundLightboxImage(img, vw, vh, scopeRoot)) continue;
    const rect = img.getBoundingClientRect();
    candidates.push({ img, rect });
  }

  if (candidates.length === 0) return null;

  const candidateSet = new Set(candidates.map((c) => c.img));
  let best: { img: HTMLImageElement; score: number } | null = null;

  for (const { img, rect } of candidates) {
    const score = scoreImageCandidate(doc, img, rect, vw, vh, candidateSet);
    if (!best || score > best.score) {
      best = { img, score };
    }
  }

  if (!best) return null;
  return { img: best.img, root: scopeRoot };
}

export function findLightboxImage(doc: Document): HTMLImageElement | null {
  return detectLightbox(doc)?.img ?? null;
}

export function createMediaLightboxController(
  doc: Document,
  options: MediaLightboxOptions,
): MediaLightboxController {
  let started = false;
  let activeImg: HTMLImageElement | null = null;
  let activeRoot: HTMLElement | null = null;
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
      activeImg.style.removeProperty('transform-origin');
      activeImg.style.removeProperty('transition');
      activeImg.setAttribute('data-mui-lightbox-zoomed', 'false');
    } else {
      activeImg.style.transformOrigin = 'center center';
      activeImg.style.transition =
        animate && !dragging ? 'transform 160ms cubic-bezier(0.22, 1, 0.36, 1)' : 'none';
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
    if (activeImg) {
      activeImg.style.removeProperty('transform');
      activeImg.style.removeProperty('transform-origin');
      activeImg.style.removeProperty('transition');
      activeImg.removeAttribute('data-mui-lightbox-img');
      activeImg.removeAttribute('data-mui-lightbox-zoomed');
      activeImg.removeAttribute('data-mui-lightbox-dragging');
      activeImg = null;
    }
    if (activeRoot) {
      activeRoot.removeAttribute('data-mui-lightbox-root');
      activeRoot = null;
    }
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
    bar.setAttribute('aria-orientation', 'vertical');
    bar.setAttribute('aria-label', 'Media lightbox controls');

    const zoomInBtn = createBtn('Zoom in', '+', 'Zoom in (+)', () => setZoom(scale + ZOOM_STEP));
    const zoomLabel = doc.createElement('span');
    zoomLabel.className = 'mui-ml-zoom';
    zoomLabel.textContent = '100%';
    const zoomOutBtn = createBtn('Zoom out', '−', 'Zoom out (-)', () => setZoom(scale - ZOOM_STEP));

    const div1 = doc.createElement('span');
    div1.className = 'mui-ml-sep';
    div1.setAttribute('aria-hidden', 'true');

    const rotRightBtn = createBtn('Rotate right 90 degrees', '⟳', 'Rotate right (R)', () =>
      rotateBy(90),
    );
    const rotLeftBtn = createBtn('Rotate left 90 degrees', '⟲', 'Rotate left (Shift+R)', () =>
      rotateBy(-90),
    );

    const div2 = doc.createElement('span');
    div2.className = 'mui-ml-sep';
    div2.setAttribute('aria-hidden', 'true');

    const resetBtn = createBtn('Reset image view', 'Reset', 'Reset (0)', () => resetTransform(true));
    resetBtn.classList.add('mui-ml-reset');

    bar.append(zoomInBtn, zoomLabel, zoomOutBtn, div1, rotRightBtn, rotLeftBtn, div2, resetBtn);
    (doc.body ?? doc.documentElement)?.appendChild(bar);

    barEl = bar;
    zoomLabelEl = zoomLabel;
    resetBtnEl = resetBtn;
    updateToolbarDisplay();
  };

  const isInteractiveControlTarget = (target: Element): boolean =>
    Boolean(
      target.closest(
        `#${MEDIA_CONTROLS_ID}, button, [role="button"], a, [role="navigation"], [role="menu"]`,
      ),
    );

  const isEventOverActiveImage = (
    target: Element | null,
    clientX: number,
    clientY: number,
  ): boolean => {
    if (!activeImg || !target) return false;
    if (isInteractiveControlTarget(target)) return false;
    if (target === activeImg || activeImg.contains(target)) return true;

    const rect = activeImg.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      const insideBox =
        clientX >= rect.left &&
        clientX <= rect.right &&
        clientY >= rect.top &&
        clientY <= rect.bottom;
      if (insideBox && (!activeRoot || activeRoot.contains(target))) {
        return true;
      }
    }
    return false;
  };

  const onWheel = (event: WheelEvent): void => {
    if (!options.isEnabled() || !activeImg || !activeImg.isConnected) return;
    const target = event.target instanceof Element ? event.target : null;
    if (!isEventOverActiveImage(target, event.clientX, event.clientY)) return;

    event.preventDefault();
    event.stopPropagation();
    const factor = 1 - event.deltaY * 0.0018;
    setZoom(scale * factor, false);
  };

  const onDblClick = (event: MouseEvent): void => {
    if (!options.isEnabled() || !activeImg || !activeImg.isConnected) return;
    const target = event.target instanceof Element ? event.target : null;
    if (!isEventOverActiveImage(target, event.clientX, event.clientY)) return;

    event.preventDefault();
    event.stopPropagation();
    setZoom(scale > 1.05 ? 1 : 2, true);
  };

  const onPointerDown = (event: PointerEvent): void => {
    if (!options.isEnabled() || !activeImg || !activeImg.isConnected) return;
    if (event.button !== 0 || scale <= 1) return;
    const target = event.target instanceof Element ? event.target : null;
    if (!isEventOverActiveImage(target, event.clientX, event.clientY)) return;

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
    if (!options.isEnabled() || !isMessagesRoute(window.location.pathname)) {
      releaseActiveImage();
      removeToolbar();
      lastSearch = '';
      return;
    }

    const detected = detectLightbox(doc);
    if (!detected) {
      releaseActiveImage();
      removeToolbar();
      return;
    }

    const { img: found, root: foundRoot } = detected;
    const currentSrc = found.currentSrc || found.src || '';
    const currentSearch = window.location.search || '';
    const mediaChanged =
      found !== activeImg || currentSrc !== lastImgSrc || currentSearch !== lastSearch;

    if (found !== activeImg) {
      releaseActiveImage();
      activeImg = found;
      activeImg.setAttribute('data-mui-lightbox-img', 'true');
    }

    if (foundRoot !== activeRoot) {
      activeRoot?.removeAttribute('data-mui-lightbox-root');
      activeRoot = foundRoot;
      activeRoot?.setAttribute('data-mui-lightbox-root', 'true');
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

  const onImageLoadCapture = (event: Event): void => {
    if (!options.isEnabled()) return;
    if (event.target instanceof HTMLImageElement) {
      sync();
    }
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
        doc.addEventListener('load', onImageLoadCapture, true);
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
        doc.removeEventListener('load', onImageLoadCapture, true);
        window.removeEventListener('popstate', onRouteSignal);
        window.removeEventListener(ROUTE_BRIDGE_EVENT, onRouteSignal);
        started = false;
      }
      releaseActiveImage();
      removeToolbar();
    },
  };
}
