import { findChatComposer } from './instantTypeController';

export interface LikeConfirmOptions {
  isEnabled: () => boolean;
}

export interface LikeConfirmController {
  start: () => void;
  onRouteChange: () => void;
  destroy: () => void;
}

export const LIKE_CONFIRM_PILL_ID = 'mui-like-confirm-pill';
const ARM_TIMEOUT_MS = 1600;

const EXCLUDE_LABEL_RX =
  /nhấn enter để gửi|press enter to send|chọn biểu tượng cảm xúc|choose an emoji|bày tỏ cảm xúc|react/i;

const QUICK_LIKE_LABEL_PATTERNS = [
  /gửi\s+(?:một\s+)?lượt thích/i,
  /send\s+(?:a\s+)?like/i,
  /^gửi\s+biểu tượng cảm xúc$/i,
  /^send\s+(?:an?\s+)?emoji$/i,
  /^(?:gửi|send)\s+(?:a\s+|an\s+|một\s+)?(?:\p{Extended_Pictographic}|👍|❤|♥)/iu,
];

export function isQuickLikeButton(el: Element | null): boolean {
  if (!(el instanceof HTMLElement)) return false;
  if (el.tagName !== 'BUTTON' && el.getAttribute('role') !== 'button') return false;
  const label = (el.getAttribute('aria-label') ?? el.getAttribute('title') ?? '').trim();
  if (!label) return false;
  if (EXCLUDE_LABEL_RX.test(label)) return false;
  return QUICK_LIKE_LABEL_PATTERNS.some((rx) => rx.test(label));
}

function findQuickLikeButtonFromTarget(doc: Document, target: EventTarget | null): HTMLElement | null {
  let curr = target instanceof Element ? target : null;
  while (curr && curr !== doc.body && curr !== doc.documentElement) {
    if (isQuickLikeButton(curr)) {
      const btn = curr as HTMLElement;
      // Scope strictly to the chat composer area inside [role="main"], never message rows or dialogs
      if (!btn.closest('[role="main"]')) return null;
      if (btn.closest('[role="dialog"], [role="menu"], [role="grid"]')) return null;
      return btn;
    }
    curr = curr.parentElement;
  }
  return null;
}

export function createLikeConfirmController(
  doc: Document,
  options: LikeConfirmOptions,
): LikeConfirmController {
  let started = false;
  let armedBtn: HTMLElement | null = null;
  let armTimer: ReturnType<typeof setTimeout> | null = null;
  let pillEl: HTMLDivElement | null = null;

  const ensurePill = (): HTMLDivElement => {
    if (pillEl && pillEl.isConnected) return pillEl;
    doc.getElementById(LIKE_CONFIRM_PILL_ID)?.remove();
    const el = doc.createElement('div');
    el.id = LIKE_CONFIRM_PILL_ID;
    el.setAttribute('role', 'status');
    el.setAttribute('aria-live', 'polite');
    el.setAttribute('data-visible', 'false');
    (doc.body ?? doc.documentElement)?.appendChild(el);
    pillEl = el;
    return el;
  };

  const disarm = (): void => {
    if (armTimer !== null) {
      clearTimeout(armTimer);
      armTimer = null;
    }
    if (armedBtn) {
      armedBtn.removeAttribute('data-mui-like-armed');
      armedBtn = null;
    }
    if (pillEl) {
      pillEl.setAttribute('data-visible', 'false');
    }
  };

  const armButton = (btn: HTMLElement): void => {
    disarm();
    armedBtn = btn;
    btn.setAttribute('data-mui-like-armed', 'true');

    const label = btn.getAttribute('aria-label') ?? btn.getAttribute('title') ?? '';
    const isVi = /gửi|thích|biểu tượng/i.test(label);
    const pill = ensurePill();
    pill.textContent = isVi ? 'Bấm lần nữa để gửi' : 'Click again to send';

    const rect = btn.getBoundingClientRect();
    const viewportW = doc.documentElement?.clientWidth || window.innerWidth || 1280;
    const viewportH = doc.documentElement?.clientHeight || window.innerHeight || 800;

    if (rect.width > 0 && rect.height > 0) {
      const rightPx = Math.max(12, Math.round(viewportW - rect.right));
      const bottomPx = Math.max(12, Math.round(viewportH - rect.top + 8));
      pill.style.right = `${rightPx}px`;
      pill.style.bottom = `${bottomPx}px`;
    } else {
      pill.style.right = '24px';
      pill.style.bottom = '64px';
    }
    pill.setAttribute('data-visible', 'true');

    armTimer = setTimeout(() => {
      disarm();
    }, ARM_TIMEOUT_MS);
  };

  const onClickCapture = (event: MouseEvent): void => {
    if (!options.isEnabled()) {
      disarm();
      return;
    }

    const btn = findQuickLikeButtonFromTarget(doc, event.target);
    if (!btn) {
      if (armedBtn) disarm();
      return;
    }

    // Never interfere if the user has text typed in the composer
    const composer = findChatComposer(doc);
    if (composer && (composer.textContent?.trim().length ?? 0) > 0) {
      disarm();
      return;
    }

    // Second click while armed -> allow native send cleanly!
    if (armedBtn === btn) {
      disarm();
      return;
    }

    // First click -> block accidental send and arm confirmation pill
    event.preventDefault();
    event.stopImmediatePropagation();
    armButton(btn);
  };

  const onKeyDown = (): void => {
    if (armedBtn) disarm();
  };

  return {
    start() {
      if (started) return;
      started = true;
      doc.addEventListener('click', onClickCapture, true);
      doc.addEventListener('keydown', onKeyDown, true);
    },

    onRouteChange() {
      disarm();
    },

    destroy() {
      if (started) {
        doc.removeEventListener('click', onClickCapture, true);
        doc.removeEventListener('keydown', onKeyDown, true);
        started = false;
      }
      disarm();
      pillEl?.remove();
      pillEl = null;
    },
  };
}
