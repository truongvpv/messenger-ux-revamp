import {
  findActiveMainContainer,
  findInfoButton,
  findRightSidebarContainer,
} from '../messenger/domDetector';
import type { PrivacyMode } from '../shared/settings';

export interface PrivacyShieldOptions {
  isEnabled: () => boolean;
  getMode: () => PrivacyMode;
  onModeChange: (next: PrivacyMode) => void;
}

export interface PrivacyShieldController {
  start: () => void;
  sync: () => void;
  destroy: () => void;
}

export const PRIVACY_TOAST_ID = 'mui-privacy-toast';
const TOAST_DURATION_MS = 1350;

export function createPrivacyShieldController(
  doc: Document,
  options: PrivacyShieldOptions,
): PrivacyShieldController {
  let started = false;
  let toastEl: HTMLDivElement | null = null;
  let toastTimer: ReturnType<typeof setTimeout> | null = null;
  let taggedChatHeader: HTMLElement | null = null;
  let taggedMessageScroller: HTMLElement | null = null;

  const findStrictChatHeader = (
    main: HTMLElement,
    rightSidebar: HTMLElement | null,
  ): HTMLElement | null => {
    const grid = main.querySelector<HTMLElement>('[role="grid"]');
    const log = main.querySelector<HTMLElement>('[role="log"]');
    const composer = main.querySelector<HTMLElement>('[role="textbox"]');

    const isSafeHeader = (el: HTMLElement): boolean => {
      if (
        rightSidebar &&
        (el === rightSidebar || el.contains(rightSidebar) || rightSidebar.contains(el))
      ) {
        return false;
      }
      if (grid && (el === grid || el.contains(grid))) return false;
      if (log && (el === log || el.contains(log))) return false;
      if (composer && (el === composer || el.contains(composer))) return false;
      const rect = el.getBoundingClientRect();
      if (rect.height > 110) return false;
      return true;
    };

    const explicit = main.querySelector<HTMLElement>('header');
    if (explicit && isSafeHeader(explicit)) {
      return explicit;
    }

    const infoBtn = findInfoButton(doc);
    if (infoBtn && main.contains(infoBtn)) {
      let curr = infoBtn.parentElement;
      // Pick the INNERMOST safe header bar holding the conversation title/avatar + "i" button
      // (NEVER walk up to a shared ancestor wrapping messages or the right sidebar!)
      while (curr && curr !== main) {
        if (!isSafeHeader(curr)) break;
        if (curr.querySelector('h1, h2, h3, a[href], img')) {
          return curr;
        }
        curr = curr.parentElement;
      }
    }

    return null;
  };

  const findFallbackMessageScroller = (
    main: HTMLElement,
    rightSidebar: HTMLElement | null,
    chatHeader: HTMLElement | null,
  ): HTMLElement | null => {
    // Only needed if Facebook renders messages WITHOUT [role="row"] inside [role="main"]
    const rows = Array.from(main.querySelectorAll<HTMLElement>('[role="row"]')).filter(
      (r) => !rightSidebar || !rightSidebar.contains(r),
    );
    if (rows.length > 0) return null;

    const composer = main.querySelector<HTMLElement>('[role="textbox"]');
    const candidates = Array.from(main.querySelectorAll<HTMLElement>('div'));
    for (const el of candidates) {
      if (
        rightSidebar &&
        (el === rightSidebar || el.contains(rightSidebar) || rightSidebar.contains(el))
      ) {
        continue;
      }
      if (chatHeader && (el === chatHeader || el.contains(chatHeader) || chatHeader.contains(el))) {
        continue;
      }
      if (composer && (el === composer || el.contains(composer))) continue;
      const style = window.getComputedStyle(el);
      if (style.overflowY === 'auto' || style.overflowY === 'scroll') {
        const rect = el.getBoundingClientRect();
        if (rect.height >= 200 || rect.height === 0) {
          return el;
        }
      }
    }
    return null;
  };

  const syncPrivacyRegions = (active: boolean): void => {
    let nextHeader: HTMLElement | null = null;
    let nextScroller: HTMLElement | null = null;

    if (active) {
      const main = findActiveMainContainer(doc);
      if (main) {
        const rightSidebar = findRightSidebarContainer(doc);
        nextHeader = findStrictChatHeader(main, rightSidebar);
        nextScroller = findFallbackMessageScroller(main, rightSidebar, nextHeader);
      }
    }

    if (taggedChatHeader && taggedChatHeader !== nextHeader) {
      taggedChatHeader.removeAttribute('data-mui-chat-header');
      taggedChatHeader = null;
    }
    if (nextHeader) {
      taggedChatHeader = nextHeader;
      if (nextHeader.getAttribute('data-mui-chat-header') !== 'true') {
        nextHeader.setAttribute('data-mui-chat-header', 'true');
      }
    }

    if (taggedMessageScroller && taggedMessageScroller !== nextScroller) {
      taggedMessageScroller.removeAttribute('data-mui-privacy-msgs');
      taggedMessageScroller = null;
    }
    if (nextScroller) {
      taggedMessageScroller = nextScroller;
      if (nextScroller.getAttribute('data-mui-privacy-msgs') !== 'true') {
        nextScroller.setAttribute('data-mui-privacy-msgs', 'true');
      }
    }
  };

  const hideToast = (): void => {
    if (toastTimer !== null) {
      clearTimeout(toastTimer);
      toastTimer = null;
    }
    if (toastEl) {
      toastEl.setAttribute('data-visible', 'false');
    }
  };

  const showToast = (message: string): void => {
    if (!toastEl || !toastEl.isConnected) {
      doc.getElementById(PRIVACY_TOAST_ID)?.remove();
      toastEl = doc.createElement('div');
      toastEl.id = PRIVACY_TOAST_ID;
      toastEl.setAttribute('role', 'status');
      toastEl.setAttribute('aria-live', 'polite');
      (doc.body ?? doc.documentElement)?.appendChild(toastEl);
    }

    toastEl.textContent = message;
    toastEl.setAttribute('data-visible', 'true');

    if (toastTimer !== null) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toastTimer = null;
      toastEl?.setAttribute('data-visible', 'false');
    }, TOAST_DURATION_MS);
  };

  const applyPrivacyAttr = (): void => {
    const root = doc.documentElement;
    if (!root) return;

    const active = options.isEnabled() && options.getMode() === 'on';
    if (active) {
      root.setAttribute('data-mui-privacy', 'on');
    } else {
      root.removeAttribute('data-mui-privacy');
    }
    syncPrivacyRegions(active);
  };

  const onKeyDown = (event: KeyboardEvent): void => {
    if (!options.isEnabled()) return;
    if (!event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    // Check event.code === 'KeyB' first so macOS Option+B (which outputs '∫') works reliably!
    if (event.code !== 'KeyB' && event.key.toLowerCase() !== 'b') return;

    event.preventDefault();
    event.stopPropagation();

    const next: PrivacyMode = options.getMode() === 'on' ? 'off' : 'on';
    options.onModeChange(next);
    applyPrivacyAttr();
    showToast(next === 'on' ? 'Privacy Shield: ON' : 'Privacy Shield: OFF');
  };

  return {
    start() {
      if (!started) {
        started = true;
        doc.addEventListener('keydown', onKeyDown, true);
      }
      applyPrivacyAttr();
    },

    sync() {
      applyPrivacyAttr();
    },

    destroy() {
      if (started) {
        doc.removeEventListener('keydown', onKeyDown, true);
        started = false;
      }
      hideToast();
      syncPrivacyRegions(false);
      toastEl?.remove();
      toastEl = null;
      doc.documentElement?.removeAttribute('data-mui-privacy');
    },
  };
}
