import {
  findInfoButton,
  findRightSidebarContainer,
  isInfoButtonElement,
  isRightSidebarOpen,
} from '../messenger/domDetector';
import type { PolishSettings } from '../shared/settings';

export interface SidebarController {
  start: () => void;
  sync: () => { infoButtonFound: boolean; rightSidebarOpen: boolean };
  destroy: () => void;
}

const SIDEBAR_ENTER_MS = 540;
const SIDEBAR_CLOSE_MS = 420;
const FALLBACK_SIDEBAR_WIDTH = 360;
const FALLBACK_SIDEBAR_TOP = 56;

export function createSidebarController(
  doc: Document,
  getSettings: () => PolishSettings,
): SidebarController {
  let started = false;
  let boundInfoBtn: HTMLElement | null = null;
  let trackedSidebar: HTMLElement | null = null;
  let bypassNextClick = false;
  let initialized = false;
  let closingInFlight = false;

  let enterSettleTimer: ReturnType<typeof setTimeout> | null = null;
  let exitDispatchTimer: ReturnType<typeof setTimeout> | null = null;
  let fastMountObserver: MutationObserver | null = null;
  let resizeObserver: ResizeObserver | null = null;
  const taggedItems = new Set<HTMLElement>();

  const clearTaggedItems = (): void => {
    for (const el of taggedItems) {
      el.removeAttribute('data-mui-rs-item');
    }
    taggedItems.clear();
  };

  const syncRightSidebarItems = (sidebar: HTMLElement): void => {
    const candidates = Array.from(
      sidebar.querySelectorAll<HTMLElement>('button, [role="button"], a[href]'),
    );
    const nextItems = new Set<HTMLElement>();

    for (const el of candidates) {
      const rect = el.getBoundingClientRect();
      const isSmallCircle =
        (rect.width > 0 && rect.width <= 68 && rect.height <= 68) ||
        (rect.width === 0 && (el.textContent?.trim().length ?? 0) <= 3);

      const kind = isSmallCircle ? 'circle' : 'row';

      // Skip nested non-circle links/buttons inside an already-tagged row
      if (kind === 'row') {
        const parentTaggedRow = el.parentElement?.closest<HTMLElement>('[data-mui-rs-item="row"]');
        if (parentTaggedRow && nextItems.has(parentTaggedRow)) continue;
      }

      nextItems.add(el);
      if (el.getAttribute('data-mui-rs-item') !== kind) {
        el.setAttribute('data-mui-rs-item', kind);
      }
    }

    for (const old of taggedItems) {
      if (!nextItems.has(old)) {
        old.removeAttribute('data-mui-rs-item');
      }
    }
    taggedItems.clear();
    nextItems.forEach((el) => taggedItems.add(el));
  };

  const stopFastMountObserver = (): void => {
    fastMountObserver?.disconnect();
    fastMountObserver = null;
  };

  const measureSidebarWidth = (sidebar: HTMLElement): number => {
    // Measure natural unconstrained width (before pre-enter/closing constraints!)
    const rect = sidebar.getBoundingClientRect();
    const scrollW = sidebar.scrollWidth;
    const computed = window.getComputedStyle(sidebar);
    const computedW = Number.parseFloat(computed.width);
    const computedMinW = Number.parseFloat(computed.minWidth);
    const computedBasis = Number.parseFloat(computed.flexBasis);

    const candidates = [rect.width, scrollW, computedW, computedMinW, computedBasis].filter(
      (n) => Number.isFinite(n) && n >= 220 && n <= 600,
    );
    if (candidates.length > 0) {
      return Math.round(Math.max(...candidates));
    }

    const existing = Number.parseInt(sidebar.style.getPropertyValue('--mui-rs-width'), 10);
    if (!Number.isNaN(existing) && existing >= 220) return existing;
    return FALLBACK_SIDEBAR_WIDTH;
  };

  const measureSidebarTop = (sidebar: HTMLElement): number => {
    const rect = sidebar.getBoundingClientRect();
    if (rect.top > 0 && rect.top < 200) {
      return Math.round(rect.top);
    }
    const banner = doc.querySelector<HTMLElement>('[role="banner"]');
    const bannerRect = banner?.getBoundingClientRect();
    if (bannerRect && bannerRect.bottom > 0 && bannerRect.bottom < 200) {
      return Math.round(bannerRect.bottom);
    }
    return FALLBACK_SIDEBAR_TOP;
  };

  const findVisualCardElement = (sidebar: HTMLElement): HTMLElement => {
    const outerRect = sidebar.getBoundingClientRect();
    let curr: HTMLElement = sidebar;
    let best: HTMLElement = sidebar;

    for (let depth = 0; depth < 4; depth++) {
      const style = window.getComputedStyle(curr);
      const radius = Number.parseFloat(style.borderRadius || '0');
      if (Number.isFinite(radius) && radius >= 4) {
        best = curr;
        break;
      }
      const children = Array.from(curr.children).filter(
        (c): c is HTMLElement => c instanceof HTMLElement,
      );
      if (children.length !== 1) break;
      const child = children[0];
      const childRect = child.getBoundingClientRect();
      if (
        outerRect.width > 0 &&
        childRect.width >= outerRect.width - 40 &&
        childRect.height >= outerRect.height - 40
      ) {
        curr = child;
      } else {
        break;
      }
    }
    return best;
  };

  const syncSidebarMetrics = (sidebar: HTMLElement): void => {
    const state = sidebar.getAttribute('data-mui-sidebar-state');
    const isAnimating =
      state === 'pre-enter' ||
      state === 'entering' ||
      state === 'pre-close' ||
      state === 'closing';

    if (isAnimating) return;

    const visualCard = findVisualCardElement(sidebar);
    const cardRect = visualCard.getBoundingClientRect();
    const sidebarRect = sidebar.getBoundingClientRect();
    const activeRect = cardRect.width >= 200 && cardRect.height >= 200 ? cardRect : sidebarRect;

    const widthPx =
      activeRect.width >= 200 && activeRect.width <= 600
        ? Math.round(activeRect.width)
        : measureSidebarWidth(sidebar);
    const topPx =
      activeRect.top > 0 && activeRect.top < 200
        ? Math.round(activeRect.top)
        : measureSidebarTop(sidebar);

    // Use layout viewport (clientWidth/clientHeight), NEVER window.innerWidth (which includes
    // browser scrollbars and shifts `right` leftward by ~16px!).
    const viewportW = doc.documentElement?.clientWidth || window.innerWidth;
    const viewportH = doc.documentElement?.clientHeight || window.innerHeight;
    const hasValidBox = activeRect.width >= 200 && activeRect.height >= 200;
    const rightPx = hasValidBox ? Math.max(0, Math.round(viewportW - activeRect.right)) : 0;
    const bottomPx = hasValidBox ? Math.max(0, Math.round(viewportH - activeRect.bottom)) : 0;
    const computedRadius = window.getComputedStyle(visualCard).borderRadius;

    sidebar.style.setProperty('--mui-rs-width', `${widthPx}px`);
    sidebar.style.setProperty('--mui-rs-top', `${topPx}px`);
    sidebar.style.setProperty('--mui-rs-right', `${rightPx}px`);
    sidebar.style.setProperty('--mui-rs-bottom', `${bottomPx}px`);
    if (computedRadius && computedRadius !== '0px') {
      sidebar.style.setProperty('--mui-rs-radius', computedRadius);
    } else {
      sidebar.style.setProperty('--mui-rs-radius', '12px');
    }
  };

  const stopResizeObserver = (): void => {
    resizeObserver?.disconnect();
    resizeObserver = null;
  };

  const observeSidebarBox = (sidebar: HTMLElement): void => {
    stopResizeObserver();
    if (typeof ResizeObserver === 'undefined') return;
    resizeObserver = new ResizeObserver(() => {
      if (trackedSidebar === sidebar && sidebar.isConnected) {
        syncSidebarMetrics(sidebar);
      }
    });
    resizeObserver.observe(sidebar);
    const visualCard = findVisualCardElement(sidebar);
    if (visualCard !== sidebar) {
      resizeObserver.observe(visualCard);
    }
  };

  const clearSidebarMetrics = (sidebar: HTMLElement): void => {
    sidebar.removeAttribute('data-mui-right-sidebar');
    sidebar.removeAttribute('data-mui-sidebar-state');
    sidebar.style.removeProperty('--mui-rs-width');
    sidebar.style.removeProperty('--mui-rs-top');
    sidebar.style.removeProperty('--mui-rs-right');
    sidebar.style.removeProperty('--mui-rs-bottom');
    sidebar.style.removeProperty('--mui-rs-radius');
  };

  const onWindowResize = (): void => {
    if (trackedSidebar && trackedSidebar.isConnected) {
      syncSidebarMetrics(trackedSidebar);
    }
  };

  const attachSidebarElement = (sidebar: HTMLElement, animateEnter: boolean): void => {
    const changed = trackedSidebar !== sidebar;
    if (trackedSidebar && changed) {
      clearSidebarMetrics(trackedSidebar);
    }

    trackedSidebar = sidebar;
    syncSidebarMetrics(sidebar);
    sidebar.setAttribute('data-mui-right-sidebar', 'true');
    if (changed) {
      observeSidebarBox(sidebar);
    }

    if (animateEnter && getSettings().sidebarAnimation) {
      // 1. Set collapsed start state with transition: none
      sidebar.setAttribute('data-mui-sidebar-state', 'pre-enter');
      // 2. Force synchronous reflow so the browser commits the 0px start frame
      void sidebar.offsetWidth;
      // 3. Transition smoothly from 0px -> exact natural widthPx (zero end pop!)
      sidebar.setAttribute('data-mui-sidebar-state', 'entering');

      if (enterSettleTimer !== null) clearTimeout(enterSettleTimer);
      enterSettleTimer = setTimeout(() => {
        enterSettleTimer = null;
        if (
          trackedSidebar === sidebar &&
          sidebar.getAttribute('data-mui-sidebar-state') === 'entering'
        ) {
          sidebar.setAttribute('data-mui-sidebar-state', 'open');
          syncSidebarMetrics(sidebar);
        }
      }, SIDEBAR_ENTER_MS);
    } else if (!sidebar.getAttribute('data-mui-sidebar-state')) {
      sidebar.setAttribute('data-mui-sidebar-state', 'open');
    }
  };

  const startFastMountObserver = (): void => {
    stopFastMountObserver();
    if (!doc.body) return;
    fastMountObserver = new MutationObserver(() => {
      const found = findRightSidebarContainer(doc);
      if (found) {
        stopFastMountObserver();
        attachSidebarElement(found, true);
      }
    });
    fastMountObserver.observe(doc.body, { childList: true, subtree: true });
  };

  const findClickedInfoButton = (target: EventTarget | null): HTMLElement | null => {
    let curr = target instanceof Element ? target : null;
    while (curr && curr !== doc.body && curr !== doc.documentElement) {
      if (
        curr.getAttribute('data-mui-info-btn') === 'true' ||
        ((curr.tagName === 'BUTTON' || curr.getAttribute('role') === 'button') &&
          isInfoButtonElement(curr))
      ) {
        return curr as HTMLElement;
      }
      curr = curr.parentElement;
    }
    return null;
  };

  // Document-level capture delegation ensures clicks are ALWAYS caught even if Facebook React
  // swaps the "i" button DOM node between open and closed states!
  const onDocumentClickCapture = (event: MouseEvent): void => {
    const clickedInfoBtn = findClickedInfoButton(event.target);
    if (!clickedInfoBtn) return;

    if (bypassNextClick) {
      bypassNextClick = false;
      return;
    }

    const settings = getSettings();
    if (!settings.enabled || !settings.sidebarAnimation) return;

    if (closingInFlight) {
      event.preventDefault();
      event.stopImmediatePropagation();
      return;
    }

    const sidebar = findRightSidebarContainer(doc);
    if (sidebar && isRightSidebarOpen(doc)) {
      event.preventDefault();
      event.stopImmediatePropagation();

      closingInFlight = true;
      const widthPx = measureSidebarWidth(sidebar);
      sidebar.style.setProperty('--mui-rs-width', `${widthPx}px`);
      sidebar.setAttribute('data-mui-right-sidebar', 'true');
      // 1. Pin current natural width with transition: none
      sidebar.setAttribute('data-mui-sidebar-state', 'pre-close');
      // 2. Force reflow so transition starts cleanly from full widthPx
      void sidebar.offsetWidth;
      // 3. Glide smoothly down to 0px
      sidebar.setAttribute('data-mui-sidebar-state', 'closing');

      if (exitDispatchTimer !== null) clearTimeout(exitDispatchTimer);
      exitDispatchTimer = setTimeout(() => {
        exitDispatchTimer = null;
        closingInFlight = false;
        const btn = clickedInfoBtn.isConnected ? clickedInfoBtn : findInfoButton(doc);
        if (btn && isRightSidebarOpen(doc)) {
          bypassNextClick = true;
          btn.click();
        }
      }, SIDEBAR_CLOSE_MS);
      return;
    }

    // Opening: immediately observe DOM so enter animation triggers on first mounted frame
    startFastMountObserver();
  };

  const sync = (): { infoButtonFound: boolean; rightSidebarOpen: boolean } => {
    const btn = findInfoButton(doc);
    if (boundInfoBtn && boundInfoBtn !== btn) {
      boundInfoBtn.removeAttribute('data-mui-info-btn');
    }
    boundInfoBtn = btn;
    if (btn && btn.getAttribute('data-mui-info-btn') !== 'true') {
      btn.setAttribute('data-mui-info-btn', 'true');
    }

    const sidebar = findRightSidebarContainer(doc);
    if (!sidebar) {
      clearTaggedItems();
      stopResizeObserver();
      if (trackedSidebar) {
        clearSidebarMetrics(trackedSidebar);
        trackedSidebar = null;
      }
      initialized = true;
      return { infoButtonFound: Boolean(btn), rightSidebarOpen: false };
    }

    const isNewSidebar = sidebar !== trackedSidebar;
    attachSidebarElement(sidebar, initialized && isNewSidebar);
    syncRightSidebarItems(sidebar);
    initialized = true;
    return { infoButtonFound: Boolean(btn), rightSidebarOpen: true };
  };

  return {
    start() {
      if (!started) {
        started = true;
        doc.addEventListener('click', onDocumentClickCapture, true);
        window.addEventListener('resize', onWindowResize, { passive: true });
      }
      sync();
    },

    sync,

    destroy() {
      if (started) {
        doc.removeEventListener('click', onDocumentClickCapture, true);
        window.removeEventListener('resize', onWindowResize);
        started = false;
      }
      stopFastMountObserver();
      stopResizeObserver();
      if (enterSettleTimer !== null) {
        clearTimeout(enterSettleTimer);
        enterSettleTimer = null;
      }
      if (exitDispatchTimer !== null) {
        clearTimeout(exitDispatchTimer);
        exitDispatchTimer = null;
      }
      closingInFlight = false;
      if (boundInfoBtn) {
        boundInfoBtn.removeAttribute('data-mui-info-btn');
        boundInfoBtn = null;
      }
      if (trackedSidebar) {
        clearSidebarMetrics(trackedSidebar);
        trackedSidebar = null;
      }
      clearTaggedItems();
    },
  };
}
