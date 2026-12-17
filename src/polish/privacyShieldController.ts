import { findInfoButton } from '../messenger/domDetector';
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
  let windowUnfocused = false;
  let lastNonOnMode: 'off' | 'auto' = 'off';
  let toastEl: HTMLDivElement | null = null;
  let toastTimer: ReturnType<typeof setTimeout> | null = null;
  let taggedChatHeader: HTMLElement | null = null;

  const syncChatHeaderTag = (active: boolean): void => {
    let nextHeader: HTMLElement | null = null;
    if (active) {
      const main = doc.querySelector<HTMLElement>('[role="main"]');
      if (main) {
        const explicit = main.querySelector<HTMLElement>('header');
        if (explicit) {
          nextHeader = explicit;
        } else {
          const grid = main.querySelector('[role="grid"]');
          const infoBtn = findInfoButton(doc);
          if (infoBtn && main.contains(infoBtn)) {
            let curr = infoBtn.parentElement;
            while (curr && curr !== main) {
              if (
                (!grid || !curr.contains(grid)) &&
                curr.querySelector('h1, h2, h3, a[href], img')
              ) {
                nextHeader = curr;
              }
              curr = curr.parentElement;
            }
          }
        }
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

    const mode = options.getMode();
    if (mode !== 'on') {
      lastNonOnMode = mode;
    }

    const active =
      options.isEnabled() && (mode === 'on' || (mode === 'auto' && windowUnfocused));

    if (active) {
      root.setAttribute('data-mui-privacy', 'on');
    } else {
      root.removeAttribute('data-mui-privacy');
    }
    syncChatHeaderTag(active);
  };

  const onWindowBlur = (): void => {
    windowUnfocused = true;
    applyPrivacyAttr();
  };

  const onWindowFocus = (): void => {
    windowUnfocused = false;
    applyPrivacyAttr();
  };

  const onVisibilityChange = (): void => {
    windowUnfocused = doc.hidden || (typeof doc.hasFocus === 'function' && !doc.hasFocus());
    applyPrivacyAttr();
  };

  const onKeyDown = (event: KeyboardEvent): void => {
    if (!options.isEnabled()) return;
    if (!event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    // Check event.code === 'KeyB' first so macOS Option+B (which outputs '∫') works reliably!
    if (event.code !== 'KeyB' && event.key.toLowerCase() !== 'b') return;

    event.preventDefault();
    event.stopPropagation();

    const current = options.getMode();
    if (current === 'on') {
      const next = lastNonOnMode;
      options.onModeChange(next);
      applyPrivacyAttr();
      showToast(next === 'auto' ? 'Privacy Shield: Auto' : 'Privacy Shield: OFF');
    } else {
      lastNonOnMode = current;
      options.onModeChange('on');
      applyPrivacyAttr();
      showToast('Privacy Shield: ON');
    }
  };

  return {
    start() {
      if (!started) {
        started = true;
        windowUnfocused = doc.hidden;
        window.addEventListener('blur', onWindowBlur);
        window.addEventListener('focus', onWindowFocus);
        doc.addEventListener('visibilitychange', onVisibilityChange);
        doc.addEventListener('keydown', onKeyDown, true);
      }
      applyPrivacyAttr();
    },

    sync() {
      applyPrivacyAttr();
    },

    destroy() {
      if (started) {
        window.removeEventListener('blur', onWindowBlur);
        window.removeEventListener('focus', onWindowFocus);
        doc.removeEventListener('visibilitychange', onVisibilityChange);
        doc.removeEventListener('keydown', onKeyDown, true);
        started = false;
      }
      hideToast();
      syncChatHeaderTag(false);
      toastEl?.remove();
      toastEl = null;
      doc.documentElement?.removeAttribute('data-mui-privacy');
    },
  };
}
