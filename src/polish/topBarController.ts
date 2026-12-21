import { isMessengerMediaRoute } from '../core/routeGuard';
import { findActiveMainContainer, findActiveNavigation } from '../messenger/domDetector';
import type { TopBarMode } from '../shared/settings';

export interface TopBarControllerOptions {
  getMode: () => TopBarMode;
  onLayoutShift?: () => void;
}

export interface TopBarController {
  start: () => void;
  sync: () => void;
  destroy: () => void;
}

export const TOPBAR_HOTZONE_ID = 'mui-topbar-hotzone';
const HIDE_GRACE_MS = 380;
/** How long the pointer must rest on the top edge before the bar slides down, so a quick pass over it does nothing. */
const REVEAL_DELAY_MS = 250;
/** The pointer counts as "on the top edge" within this many pixels of the window top. */
const EDGE_PX = 6;
const FALLBACK_BANNER_HEIGHT = 56;

function parsePx(raw: string | null | undefined): number {
  if (!raw) return 0;
  const n = Number.parseFloat(raw);
  return Number.isFinite(n) ? n : 0;
}

function isBannerHeightRange(px: number): boolean {
  return px >= 40 && px <= 76;
}

function isEmptyBannerSpacer(el: HTMLElement, banner: HTMLElement): boolean {
  if (el === banner || el.contains(banner) || banner.contains(el)) return false;
  if (el.id === TOPBAR_HOTZONE_ID) return false;
  if (el.querySelector('[role="main"], [role="navigation"], [role="banner"], a, button, input')) {
    return false;
  }
  if ((el.textContent?.trim().length ?? 0) > 0) return false;

  const rectH = Math.round(el.getBoundingClientRect().height);
  if (isBannerHeightRange(rectH)) return true;

  const style = window.getComputedStyle(el);
  return (
    isBannerHeightRange(parsePx(style.height)) || isBannerHeightRange(parsePx(style.minHeight))
  );
}

function hasTopOffsetLikeBanner(el: HTMLElement): boolean {
  const style = window.getComputedStyle(el);
  if (
    isBannerHeightRange(parsePx(style.top)) ||
    isBannerHeightRange(parsePx(style.marginTop)) ||
    isBannerHeightRange(parsePx(style.paddingTop))
  ) {
    return true;
  }
  const inlineTop = el.style.top || el.style.marginTop || el.style.paddingTop || '';
  return /--header-height/i.test(inlineTop);
}

function hasMinusBannerHeight(el: HTMLElement, viewportH: number, bannerH: number): boolean {
  const inlineH = `${el.style.height} ${el.style.minHeight} ${el.style.maxHeight}`;
  if (/--header-height/i.test(inlineH) || /100vh\s*-\s*56px/i.test(inlineH)) {
    return true;
  }
  if (viewportH < 400) return false;
  const target = viewportH - bannerH;
  const rect = el.getBoundingClientRect();
  if (rect.height > 0 && Math.abs(rect.height - target) <= 10) {
    return true;
  }
  const style = window.getComputedStyle(el);
  const compH = parsePx(style.height);
  const compMinH = parsePx(style.minHeight);
  return (
    (compH > 0 && Math.abs(compH - target) <= 10) ||
    (compMinH > 0 && Math.abs(compMinH - target) <= 10)
  );
}

export function createTopBarController(
  doc: Document,
  options: TopBarControllerOptions,
): TopBarController {
  let started = false;
  let hotzoneEl: HTMLDivElement | null = null;
  let boundBanner: HTMLElement | null = null;
  let hideTimer: ReturnType<typeof setTimeout> | null = null;
  let revealTimer: ReturnType<typeof setTimeout> | null = null;
  let layoutRaf: number | null = null;
  let revealed = false;
  let lastAppliedMode: TopBarMode | null = null;
  let cachedBannerHeight = FALLBACK_BANNER_HEIGHT;

  const taggedSpacers = new Set<HTMLElement>();
  const taggedBannerShells = new Set<HTMLElement>();
  const taggedTopOffsets = new Set<HTMLElement>();
  const taggedFullHeights = new Set<HTMLElement>();

  const clearHideTimer = (): void => {
    if (hideTimer !== null) {
      clearTimeout(hideTimer);
      hideTimer = null;
    }
  };

  const clearRevealTimer = (): void => {
    if (revealTimer !== null) {
      clearTimeout(revealTimer);
      revealTimer = null;
    }
  };

  const setRevealed = (next: boolean): void => {
    revealed = next;
    if (next) {
      doc.documentElement?.setAttribute('data-mui-topbar-revealed', 'true');
    } else {
      doc.documentElement?.removeAttribute('data-mui-topbar-revealed');
    }
  };

  const isBannerBusy = (): boolean => {
    if (!boundBanner) return false;
    const active = doc.activeElement;
    if (active && boundBanner.contains(active)) return true;
    const expandedTrigger = boundBanner.querySelector('[aria-expanded="true"]');
    if (expandedTrigger) return true;
    return false;
  };

  const revealBanner = (): void => {
    if (options.getMode() !== 'auto-hide') return;
    clearHideTimer();
    clearRevealTimer();
    if (!revealed) {
      setRevealed(true);
    }
  };

  /**
   * The pointer reached the top edge: slide the bar down once it has stayed there for
   * REVEAL_DELAY_MS. A bar that is already showing just stays (its hide timer is cancelled).
   */
  const scheduleReveal = (): void => {
    if (options.getMode() !== 'auto-hide') return;
    if (revealed) {
      revealBanner();
      return;
    }
    if (revealTimer !== null) return;
    revealTimer = setTimeout(() => {
      revealTimer = null;
      revealBanner();
    }, REVEAL_DELAY_MS);
  };

  const scheduleHideBanner = (): void => {
    if (options.getMode() !== 'auto-hide') return;
    clearHideTimer();
    hideTimer = setTimeout(() => {
      hideTimer = null;
      if (isBannerBusy()) {
        scheduleHideBanner();
        return;
      }
      setRevealed(false);
    }, HIDE_GRACE_MS);
  };

  const onBannerEnter = (): void => revealBanner();
  const onBannerLeave = (): void => scheduleHideBanner();
  const onBannerFocusIn = (): void => revealBanner();
  const onBannerFocusOut = (): void => scheduleHideBanner();

  const onHotzoneEnter = (): void => scheduleReveal();
  const onHotzoneLeave = (): void => clearRevealTimer();

  const onDocumentMouseMove = (event: MouseEvent): void => {
    if (options.getMode() !== 'auto-hide') return;
    if (event.buttons !== 0) return;
    const target = event.target as Node | null;
    const onEdge =
      event.clientY <= EDGE_PX || Boolean(hotzoneEl && target && hotzoneEl.contains(target));
    if (onEdge) {
      scheduleReveal();
      return;
    }
    // Left the edge before the delay ran out: the bar stays hidden
    clearRevealTimer();
    if (revealed && event.clientY > cachedBannerHeight + 18) {
      const target = event.target as Node | null;
      if (!boundBanner || !target || !boundBanner.contains(target)) {
        if (hideTimer === null) {
          scheduleHideBanner();
        }
      }
    }
  };

  const onWindowBlur = (): void => {
    clearRevealTimer();
    if (revealed && options.getMode() === 'auto-hide') {
      clearHideTimer();
      setRevealed(false);
    }
  };

  const unbindBanner = (): void => {
    if (!boundBanner) return;
    boundBanner.removeEventListener('mouseenter', onBannerEnter);
    boundBanner.removeEventListener('mouseleave', onBannerLeave);
    boundBanner.removeEventListener('focusin', onBannerFocusIn);
    boundBanner.removeEventListener('focusout', onBannerFocusOut);
    boundBanner.removeAttribute('data-mui-fb-banner');
    boundBanner = null;
  };

  const ensureHotzone = (): void => {
    if (hotzoneEl && hotzoneEl.isConnected) return;
    const existing = doc.getElementById(TOPBAR_HOTZONE_ID) as HTMLDivElement | null;
    if (existing) {
      hotzoneEl = existing;
    } else {
      hotzoneEl = doc.createElement('div');
      hotzoneEl.id = TOPBAR_HOTZONE_ID;
      hotzoneEl.setAttribute('aria-hidden', 'true');
      (doc.body ?? doc.documentElement)?.appendChild(hotzoneEl);
    }
    hotzoneEl.addEventListener('mouseenter', onHotzoneEnter);
    hotzoneEl.addEventListener('mouseleave', onHotzoneLeave);
  };

  const removeHotzone = (): void => {
    if (!hotzoneEl) {
      doc.getElementById(TOPBAR_HOTZONE_ID)?.remove();
      return;
    }
    hotzoneEl.removeEventListener('mouseenter', onHotzoneEnter);
    hotzoneEl.removeEventListener('mouseleave', onHotzoneLeave);
    hotzoneEl.remove();
    hotzoneEl = null;
    clearRevealTimer();
  };

  const clearWorkspaceTags = (): void => {
    for (const el of taggedSpacers) el.removeAttribute('data-mui-fb-banner-spacer');
    for (const el of taggedBannerShells) el.removeAttribute('data-mui-fb-banner-shell');
    for (const el of taggedTopOffsets) el.removeAttribute('data-mui-fb-workspace-top');
    for (const el of taggedFullHeights) el.removeAttribute('data-mui-fb-workspace-fullh');
    taggedSpacers.clear();
    taggedBannerShells.clear();
    taggedTopOffsets.clear();
    taggedFullHeights.clear();
  };

  const notifyLayoutShift = (): void => {
    if (!options.onLayoutShift) return;
    if (typeof requestAnimationFrame === 'function') {
      if (layoutRaf !== null) cancelAnimationFrame(layoutRaf);
      layoutRaf = requestAnimationFrame(() => {
        layoutRaf = null;
        options.onLayoutShift?.();
      });
    } else {
      options.onLayoutShift();
    }
  };

  const syncWorkspaceExpansion = (banner: HTMLElement | null): void => {
    const nextSpacers = new Set<HTMLElement>();
    const nextBannerShells = new Set<HTMLElement>();
    const nextTopOffsets = new Set<HTMLElement>();
    const nextFullHeights = new Set<HTMLElement>();

    const viewportH = doc.documentElement?.clientHeight || window.innerHeight;
    const main = findActiveMainContainer(doc);
    const nav = findActiveNavigation(doc);

    // 1. Detect empty spacer siblings next to [role="banner"] AND banner-only 56px wrapper shells
    if (banner) {
      let ancestor = banner.parentElement;
      for (let depth = 0; depth < 4 && ancestor && ancestor !== doc.body; depth++) {
        if ((main && ancestor.contains(main)) || (nav && ancestor.contains(nav))) {
          break;
        }
        const rectH = Math.round(ancestor.getBoundingClientRect().height);
        const style = window.getComputedStyle(ancestor);
        if (
          taggedBannerShells.has(ancestor) ||
          isBannerHeightRange(rectH) ||
          isBannerHeightRange(parsePx(style.height)) ||
          isBannerHeightRange(parsePx(style.minHeight))
        ) {
          nextBannerShells.add(ancestor);
        }
        ancestor = ancestor.parentElement;
      }

      if (banner.parentElement) {
        for (const sibling of Array.from(banner.parentElement.children)) {
          if (sibling instanceof HTMLElement && isEmptyBannerSpacer(sibling, banner)) {
            nextSpacers.add(sibling);
          }
        }
        const grandParent = banner.parentElement.parentElement;
        if (grandParent && grandParent !== doc.body) {
          for (const sibling of Array.from(grandParent.children)) {
            if (
              sibling instanceof HTMLElement &&
              sibling !== banner.parentElement &&
              isEmptyBannerSpacer(sibling, banner)
            ) {
              nextSpacers.add(sibling);
            }
          }
        }
      }
    }

    // 2. Walk workspace ancestors from [role="main"] and [role="navigation"] up to mount root
    const seeds = [main, nav].filter((el): el is HTMLElement => Boolean(el));
    const inspected = new Set<HTMLElement>();

    for (const seed of seeds) {
      let curr: HTMLElement | null = seed;
      while (curr && curr !== doc.body && curr !== doc.documentElement) {
        if (!inspected.has(curr)) {
          inspected.add(curr);
          const isSafeContainer =
            curr !== banner &&
            (!banner || !banner.contains(curr)) &&
            curr.getAttribute('role') !== 'dialog' &&
            curr.getAttribute('role') !== 'menu';

          if (isSafeContainer) {
            if (taggedTopOffsets.has(curr) || hasTopOffsetLikeBanner(curr)) {
              nextTopOffsets.add(curr);
            }
            // Only force full-viewport height on shell/column wrappers (never on inner floating cards!)
            const isShellOrColumn =
              curr === main ||
              curr === nav ||
              (main && curr.contains(main)) ||
              (nav && curr.contains(nav));
            if (
              isShellOrColumn &&
              curr.getAttribute('data-mui-left-surface') !== 'true' &&
              (taggedFullHeights.has(curr) ||
                hasMinusBannerHeight(curr, viewportH, cachedBannerHeight))
            ) {
              nextFullHeights.add(curr);
            }
          }
        }
        if (curr.id && curr.id.startsWith('mount_0_0')) break;
        curr = curr.parentElement;
      }
    }

    for (const el of nextSpacers) {
      if (el.getAttribute('data-mui-fb-banner-spacer') !== 'true') {
        el.setAttribute('data-mui-fb-banner-spacer', 'true');
      }
    }
    for (const el of nextBannerShells) {
      if (el.getAttribute('data-mui-fb-banner-shell') !== 'true') {
        el.setAttribute('data-mui-fb-banner-shell', 'true');
      }
    }
    for (const el of nextTopOffsets) {
      if (el.getAttribute('data-mui-fb-workspace-top') !== 'true') {
        el.setAttribute('data-mui-fb-workspace-top', 'true');
      }
    }
    for (const el of nextFullHeights) {
      if (el.getAttribute('data-mui-fb-workspace-fullh') !== 'true') {
        el.setAttribute('data-mui-fb-workspace-fullh', 'true');
      }
    }

    for (const old of taggedSpacers) {
      if (!nextSpacers.has(old)) old.removeAttribute('data-mui-fb-banner-spacer');
    }
    for (const old of taggedBannerShells) {
      if (!nextBannerShells.has(old)) old.removeAttribute('data-mui-fb-banner-shell');
    }
    for (const old of taggedTopOffsets) {
      if (!nextTopOffsets.has(old)) old.removeAttribute('data-mui-fb-workspace-top');
    }
    for (const old of taggedFullHeights) {
      if (!nextFullHeights.has(old)) old.removeAttribute('data-mui-fb-workspace-fullh');
    }

    taggedSpacers.clear();
    nextSpacers.forEach((e) => taggedSpacers.add(e));
    taggedBannerShells.clear();
    nextBannerShells.forEach((e) => taggedBannerShells.add(e));
    taggedTopOffsets.clear();
    nextTopOffsets.forEach((e) => taggedTopOffsets.add(e));
    taggedFullHeights.clear();
    nextFullHeights.forEach((e) => taggedFullHeights.add(e));
  };

  const sync = (): void => {
    // On /messenger_media* (full-screen photo/video viewer), never force --header-height: 0px
    // or strip top offsets from [role="main"], otherwise Facebook's top-right Share/Download/Close
    // toolbar gets clipped half off the top edge of the viewport.
    const onMediaRoute = isMessengerMediaRoute(window.location.pathname);
    const mode: TopBarMode = onMediaRoute ? 'visible' : options.getMode();
    const modeChanged = lastAppliedMode !== mode;
    const wasCollapsedLayout = lastAppliedMode === 'hidden' || lastAppliedMode === 'auto-hide';
    const isCollapsedLayout = mode === 'hidden' || mode === 'auto-hide';

    doc.documentElement?.setAttribute('data-mui-topbar', mode);

    const banner = doc.querySelector<HTMLElement>('[role="banner"]');
    if (banner && !isCollapsedLayout) {
      const rectH = Math.round(banner.getBoundingClientRect().height);
      if (isBannerHeightRange(rectH)) {
        cachedBannerHeight = rectH;
      }
    }
    doc.documentElement?.style.setProperty('--mui-topbar-h', `${cachedBannerHeight}px`);

    if (boundBanner !== banner) {
      unbindBanner();
      if (banner) {
        boundBanner = banner;
        banner.setAttribute('data-mui-fb-banner', 'true');
        banner.addEventListener('mouseenter', onBannerEnter);
        banner.addEventListener('mouseleave', onBannerLeave);
        banner.addEventListener('focusin', onBannerFocusIn);
        banner.addEventListener('focusout', onBannerFocusOut);
      }
    } else if (banner && banner.getAttribute('data-mui-fb-banner') !== 'true') {
      banner.setAttribute('data-mui-fb-banner', 'true');
    }

    if (!isCollapsedLayout) {
      clearHideTimer();
      clearRevealTimer();
      setRevealed(false);
      removeHotzone();
      clearWorkspaceTags();
    } else {
      syncWorkspaceExpansion(banner);
      if (mode === 'auto-hide') {
        ensureHotzone();
      } else {
        clearHideTimer();
        clearRevealTimer();
        setRevealed(false);
        removeHotzone();
      }
    }

    lastAppliedMode = mode;

    if (modeChanged && wasCollapsedLayout !== isCollapsedLayout) {
      notifyLayoutShift();
    }
  };

  return {
    start() {
      if (!started) {
        started = true;
        doc.addEventListener('mousemove', onDocumentMouseMove, { passive: true });
        window.addEventListener('blur', onWindowBlur);
      }
      sync();
    },

    sync,

    destroy() {
      if (started) {
        doc.removeEventListener('mousemove', onDocumentMouseMove);
        window.removeEventListener('blur', onWindowBlur);
        started = false;
      }
      clearHideTimer();
      clearRevealTimer();
      if (layoutRaf !== null) {
        cancelAnimationFrame(layoutRaf);
        layoutRaf = null;
      }
      setRevealed(false);
      removeHotzone();
      unbindBanner();
      clearWorkspaceTags();
      lastAppliedMode = null;
      doc.documentElement?.removeAttribute('data-mui-topbar');
      doc.documentElement?.removeAttribute('data-mui-topbar-revealed');
      doc.documentElement?.style.removeProperty('--mui-topbar-h');
    },
  };
}
