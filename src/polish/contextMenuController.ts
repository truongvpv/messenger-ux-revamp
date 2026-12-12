import type { PolishSettings } from '../shared/settings';

export interface ContextMenuController {
  start: () => void;
  destroy: () => void;
}

const REACT_BUTTON_PATTERNS = [
  /bày tỏ cảm xúc/i,
  /thả cảm xúc/i,
  /chọn cảm xúc/i,
  /biểu tượng cảm xúc/i,
  /cảm xúc/i,
  /\breact\b/i,
  /add reaction/i,
  /choose a reaction/i,
];

const REPLY_BUTTON_PATTERNS = [/^trả lời$/i, /^reply$/i, /trả lời tin nhắn/i, /reply to/i];
const MORE_BUTTON_PATTERNS = [/^xem thêm$/i, /^thêm$/i, /^more$/i];

const THREE_DOTS_PATTERNS = [/menu/i, /tùy chọn/i, /thêm/i, /more/i, /options/i, /actions/i];

function isEditableElement(target: Element | null): boolean {
  if (!target) return false;
  return Boolean(target.closest('input, textarea, [contenteditable="true"], [role="textbox"]'));
}

function hasSelectedText(): boolean {
  try {
    return (window.getSelection?.()?.toString().trim().length ?? 0) > 0;
  } catch {
    return false;
  }
}

function getButtonLabel(el: Element): string {
  return `${el.getAttribute('aria-label') ?? ''} ${el.getAttribute('title') ?? ''}`.trim();
}

function matchesAny(el: Element, patterns: readonly RegExp[]): boolean {
  const aria = (el.getAttribute('aria-label') ?? '').trim();
  const title = (el.getAttribute('title') ?? '').trim();
  return (
    (aria.length > 0 && patterns.some((rx) => rx.test(aria))) ||
    (title.length > 0 && patterns.some((rx) => rx.test(title)))
  );
}

function dispatchHoverSignals(el: HTMLElement | null): void {
  if (!el) return;
  const rect = el.getBoundingClientRect();
  const cx = rect.width > 0 ? rect.left + rect.width / 2 : 0;
  const cy = rect.height > 0 ? rect.top + rect.height / 2 : 0;
  const opts: MouseEventInit = { bubbles: true, cancelable: true, clientX: cx, clientY: cy };
  el.dispatchEvent(new MouseEvent('pointerover', opts));
  el.dispatchEvent(new MouseEvent('pointerenter', { bubbles: false, clientX: cx, clientY: cy }));
  el.dispatchEvent(new MouseEvent('pointermove', opts));
  el.dispatchEvent(new MouseEvent('mouseover', opts));
  el.dispatchEvent(new MouseEvent('mouseenter', { bubbles: false, clientX: cx, clientY: cy }));
  el.dispatchEvent(new MouseEvent('mousemove', opts));
}

function findThreadMenuButton(row: HTMLElement): HTMLElement | null {
  const buttons = Array.from(row.querySelectorAll<HTMLElement>('button, [role="button"]')).filter(
    (btn) => !btn.closest('a[href*="/messages/"]'),
  );
  if (buttons.length === 0) return null;

  const labeled = buttons.find((btn) => matchesAny(btn, THREE_DOTS_PATTERNS));
  return labeled ?? buttons[buttons.length - 1];
}

function findReactButtonInContainer(container: ParentNode): HTMLElement | null {
  const buttons = Array.from(container.querySelectorAll<HTMLElement>('button, [role="button"]'));

  // 1. Direct aria-label / title match for Emote / React button
  for (const btn of buttons) {
    if (matchesAny(btn, REACT_BUTTON_PATTERNS)) {
      return btn;
    }
  }

  // 2. Fallback: find the Reply ("Trả lời" / "Reply") button in the message hover toolbar
  //    and pick its sibling Emote button (excluding "More" / "Xem thêm")!
  for (const btn of buttons) {
    if (!matchesAny(btn, REPLY_BUTTON_PATTERNS)) continue;
    const toolbar = btn.parentElement?.parentElement ?? btn.parentElement;
    if (!toolbar) continue;
    const siblings = Array.from(toolbar.querySelectorAll<HTMLElement>('button, [role="button"]'));
    for (const sib of siblings) {
      if (sib === btn) continue;
      if (matchesAny(sib, REPLY_BUTTON_PATTERNS) || matchesAny(sib, MORE_BUTTON_PATTERNS)) continue;
      // Ignore composer/header buttons
      if (getButtonLabel(sib).match(/gửi|send|đính kèm|attach|gọi|call|thông tin|info/i)) continue;
      return sib;
    }
  }

  return null;
}

function findMessageReactButtonForTarget(
  main: HTMLElement,
  target: Element,
  clientY: number,
): HTMLElement | null {
  // 1. If Facebook wraps messages in [role="row"] or [role="listitem"], stay strictly inside THAT row
  //    so we never steal another message's already-mounted emote button!
  const strictRow = target.closest<HTMLElement>('[role="row"], [role="listitem"]');
  if (strictRow && main.contains(strictRow)) {
    const inRow = findReactButtonInContainer(strictRow);
    if (inRow) return inRow;
  } else {
    // 2. Non-row Facebook DOM: walk up from target while staying inside a single message container
    //    (stop before any container that holds multiple message toolbars or the composer).
    let curr: HTMLElement | null = target instanceof HTMLElement ? target : target.parentElement;
    let depth = 0;
    while (curr && curr !== main && depth < 6) {
      if (curr.querySelector('[role="textbox"]')) break;
      const replyBtns = Array.from(curr.querySelectorAll<HTMLElement>('button, [role="button"]')).filter(
        (b) => matchesAny(b, REPLY_BUTTON_PATTERNS),
      );
      if (replyBtns.length > 1) break;

      const found = findReactButtonInContainer(curr);
      if (found) return found;
      curr = curr.parentElement;
      depth++;
    }
  }

  // 3. Fallback: if Facebook renders the hovered message's toolbar in a detached overlay inside [role="main"],
  //    match ONLY a visible React button aligned vertically with the right-clicked clientY!
  if (clientY > 0) {
    const allButtons = Array.from(main.querySelectorAll<HTMLElement>('button, [role="button"]'));
    let bestBtn: HTMLElement | null = null;
    let bestDist = 56;

    for (const btn of allButtons) {
      if (!matchesAny(btn, REACT_BUTTON_PATTERNS)) continue;
      const rect = btn.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) continue;
      const midY = rect.top + rect.height / 2;
      const dist = Math.abs(midY - clientY);
      if (dist < bestDist) {
        bestDist = dist;
        bestBtn = btn;
      }
    }
    if (bestBtn) return bestBtn;
  }

  return null;
}

function isInsideChatHeaderOrComposer(main: HTMLElement, target: Element): boolean {
  if (target.closest('header')) return true;
  if (target.closest('[data-mui-info-btn="true"]')) return true;

  // Check if target is inside the top header bar (contains the "i" button or call buttons)
  const infoBtn = main.querySelector<HTMLElement>('[data-mui-info-btn="true"]');
  if (infoBtn) {
    let hdr: HTMLElement | null = infoBtn.parentElement;
    while (hdr && hdr !== main) {
      if (hdr.contains(target) && !hdr.querySelector('[role="textbox"]')) {
        // Ensure we didn't walk up to a container that holds the whole chat messages area
        const rect = hdr.getBoundingClientRect();
        if (rect.height > 0 && rect.height <= 90) return true;
      }
      hdr = hdr.parentElement;
    }
  }

  // Check if target is inside the bottom composer region
  const composer = main.querySelector<HTMLElement>('[role="textbox"][contenteditable="true"]');
  if (composer) {
    let compBar: HTMLElement | null = composer.parentElement;
    while (compBar && compBar !== main) {
      if (compBar.contains(target)) {
        const rect = compBar.getBoundingClientRect();
        if (rect.height > 0 && rect.height <= 120) return true;
      }
      compBar = compBar.parentElement;
    }
  }

  return false;
}

function collectMessageHoverTargets(main: HTMLElement, target: Element): HTMLElement[] {
  const targets: HTMLElement[] = [];
  let curr: HTMLElement | null = target instanceof HTMLElement ? target : target.parentElement;
  let depth = 0;
  while (curr && curr !== main && depth < 6) {
    targets.push(curr);
    if (
      curr.getAttribute('role') === 'row' ||
      curr.getAttribute('role') === 'listitem'
    ) {
      break;
    }
    curr = curr.parentElement;
    depth++;
  }
  return targets;
}

export function createContextMenuController(
  doc: Document,
  getSettings: () => PolishSettings,
): ContextMenuController {
  let started = false;
  const pendingTimers = new Set<ReturnType<typeof setTimeout>>();
  const activeRevealedAnchors = new Set<HTMLElement>();

  const clearTimers = (): void => {
    for (const t of pendingTimers) clearTimeout(t);
    pendingTimers.clear();
  };

  const clearRevealedAnchors = (): void => {
    for (const el of activeRevealedAnchors) {
      el.removeAttribute('data-mui-temp-reveal');
    }
    activeRevealedAnchors.clear();
  };

  const revealHiddenAncestors = (btn: HTMLElement): void => {
    clearRevealedAnchors();
    let curr: HTMLElement | null = btn;
    while (curr && curr !== doc.body && curr !== doc.documentElement) {
      if (curr.getAttribute('data-mui-left-hide-collapsed') === 'true') {
        curr.setAttribute('data-mui-temp-reveal', 'true');
        activeRevealedAnchors.add(curr);
      }
      if (curr.getAttribute('role') === 'row') break;
      curr = curr.parentElement;
    }
    if (activeRevealedAnchors.size > 0) {
      // Force synchronous reflow so Facebook's Popper reads the real non-zero bounding rect!
      void btn.offsetWidth;
    }
  };

  const triggerNativeClick = (btn: HTMLElement): void => {
    revealHiddenAncestors(btn);
    const opts: MouseEventInit = { bubbles: true, cancelable: true, button: 0 };
    btn.dispatchEvent(new MouseEvent('pointerdown', opts));
    btn.dispatchEvent(new MouseEvent('mousedown', opts));
    btn.dispatchEvent(new MouseEvent('pointerup', opts));
    btn.dispatchEvent(new MouseEvent('mouseup', opts));
    btn.click();
  };

  const onDismissKeyDown = (event: KeyboardEvent): void => {
    if (event.key === 'Escape') {
      clearRevealedAnchors();
    }
  };

  const onDismissClick = (event: MouseEvent): void => {
    if (activeRevealedAnchors.size === 0) return;
    const target = event.target instanceof Element ? event.target : null;
    // Ignore our own synthetic click on the revealed "..." button
    for (const anchor of activeRevealedAnchors) {
      if (target && anchor.contains(target)) return;
    }
    // Defer cleanup slightly so a click on a menu item completes cleanly first
    const t = setTimeout(() => {
      pendingTimers.delete(t);
      clearRevealedAnchors();
    }, 80);
    pendingTimers.add(t);
  };

  const scheduleFindAndClick = (
    hoverTargets: Array<HTMLElement | null>,
    finder: () => HTMLElement | null,
  ): void => {
    const immediate = finder();
    if (immediate) {
      triggerNativeClick(immediate);
      return;
    }

    for (const t of hoverTargets) dispatchHoverSignals(t);

    const attempt = (delayMs: number, isFinal: boolean): void => {
      const timer = setTimeout(() => {
        pendingTimers.delete(timer);
        const found = finder();
        if (found) {
          triggerNativeClick(found);
        } else if (!isFinal) {
          for (const t of hoverTargets) dispatchHoverSignals(t);
          attempt(80, true);
        }
      }, delayMs);
      pendingTimers.add(timer);
    };

    attempt(35, false);
  };

  const onContextMenuCapture = (event: MouseEvent): void => {
    const settings = getSettings();
    if (!settings.enabled || !settings.rightClickMenus) return;

    // Power-user escape hatch: Shift + Right-Click always shows native browser context menu
    if (event.shiftKey) return;

    const target = event.target instanceof Element ? event.target : null;
    if (!target) return;

    // Preserve native menu on text inputs / composer and inside already-open dialogs/menus
    if (isEditableElement(target)) return;
    if (target.closest('[role="dialog"], [role="menu"]')) return;

    // 1. Right-click on a left-sidebar conversation row -> trigger native "..." menu
    const nav = target.closest<HTMLElement>('[role="navigation"]');
    if (nav) {
      const threadRow =
        target.closest<HTMLElement>('[role="row"]') ??
        target.closest<HTMLElement>('[data-mui-chat-card="true"]');
      if (threadRow && threadRow.querySelector('a[href*="/messages/"]')) {
        event.preventDefault();
        event.stopPropagation();
        const anchor = threadRow.querySelector<HTMLElement>('a[href*="/messages/"]');
        scheduleFindAndClick([threadRow, anchor], () => findThreadMenuButton(threadRow));
        return;
      }
    }

    // 2. Right-click on a message inside [role="main"] -> trigger native emote/reaction picker
    const main = target.closest<HTMLElement>('[role="main"]');
    if (main) {
      if (hasSelectedText()) return;
      if (isInsideChatHeaderOrComposer(main, target)) return;

      // Require being inside a message row/item OR on a message bubble/media/container inside [role="main"]
      const isMessageSurface = Boolean(
        target.closest('[role="row"], [role="listitem"], [dir="auto"], [role="presentation"], img, video, svg') ||
          findMessageReactButtonForTarget(main, target, event.clientY),
      );
      if (!isMessageSurface) return;

      event.preventDefault();
      event.stopPropagation();

      const hoverTargets = collectMessageHoverTargets(main, target);
      scheduleFindAndClick(hoverTargets, () =>
        findMessageReactButtonForTarget(main, target, event.clientY),
      );
    }
  };

  return {
    start() {
      if (started) return;
      started = true;
      doc.addEventListener('contextmenu', onContextMenuCapture, true);
      window.addEventListener('keydown', onDismissKeyDown, true);
      doc.addEventListener('click', onDismissClick, true);
    },

    destroy() {
      if (started) {
        doc.removeEventListener('contextmenu', onContextMenuCapture, true);
        window.removeEventListener('keydown', onDismissKeyDown, true);
        doc.removeEventListener('click', onDismissClick, true);
        started = false;
      }
      clearTimers();
      clearRevealedAnchors();
    },
  };
}
