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

const EMOTE_PICKER_LABEL_RX =
  /bày tỏ cảm xúc|chọn cảm xúc|react|haha|buồn|phẫn nộ|thương thương|yêu thích|thích|wow|angry|sad|love|care|like|👍|❤️|😆|😮|😢|😠/i;

const GHOST_EXIT_MS = 150;
const REOPEN_DELAY_MS = 32;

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

  for (const btn of buttons) {
    if (matchesAny(btn, REACT_BUTTON_PATTERNS)) {
      return btn;
    }
  }

  for (const btn of buttons) {
    if (!matchesAny(btn, REPLY_BUTTON_PATTERNS)) continue;
    const toolbar = btn.parentElement?.parentElement ?? btn.parentElement;
    if (!toolbar) continue;
    const siblings = Array.from(toolbar.querySelectorAll<HTMLElement>('button, [role="button"]'));
    for (const sib of siblings) {
      if (sib === btn) continue;
      if (matchesAny(sib, REPLY_BUTTON_PATTERNS) || matchesAny(sib, MORE_BUTTON_PATTERNS)) continue;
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
  const strictRow = target.closest<HTMLElement>('[role="row"], [role="listitem"]');
  if (strictRow && main.contains(strictRow)) {
    const inRow = findReactButtonInContainer(strictRow);
    if (inRow) return inRow;
  } else {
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

  const infoBtn = main.querySelector<HTMLElement>('[data-mui-info-btn="true"]');
  if (infoBtn) {
    let hdr: HTMLElement | null = infoBtn.parentElement;
    while (hdr && hdr !== main) {
      if (hdr.contains(target) && !hdr.querySelector('[role="textbox"]')) {
        const rect = hdr.getBoundingClientRect();
        if (rect.height > 0 && rect.height <= 90) return true;
      }
      hdr = hdr.parentElement;
    }
  }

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
    if (curr.getAttribute('role') === 'row' || curr.getAttribute('role') === 'listitem') {
      break;
    }
    curr = curr.parentElement;
    depth++;
  }
  return targets;
}

function isVisibleElement(el: HTMLElement, doc: Document): boolean {
  if (!el.isConnected) return false;
  const style = window.getComputedStyle(el);
  if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') {
    return false;
  }
  // In real browsers (where document.body has layout dimensions), reject hidden 0x0 menu/toolbar stubs
  const bodyW = doc.body?.getBoundingClientRect().width ?? 0;
  if (bodyW > 0) {
    const rect = el.getBoundingClientRect();
    if (rect.width < 20 || rect.height < 20) {
      return false;
    }
  }
  return true;
}

const STRICT_PICKER_CONTAINER_LABEL_RX =
  /bày tỏ cảm xúc|chọn cảm xúc|choose a reaction|add reaction|react to/i;

function isReactionPopoverDialog(el: HTMLElement): boolean {
  // Never mistake Messenger's inline message hover toolbar or composer bar inside [role="main"] for a floating popover!
  if (el.closest('[role="main"], [role="row"], [role="grid"]')) return false;
  if (el.getAttribute('aria-modal') === 'true') return false;
  if (el.getAttribute('data-mui-emote-popover') === 'true') return true;

  const rect = el.getBoundingClientRect();
  if (rect.height > 140 || rect.width > 480) return false;

  const label = getButtonLabel(el);
  if (STRICT_PICKER_CONTAINER_LABEL_RX.test(label)) return true;

  const buttons = Array.from(el.querySelectorAll<HTMLElement>('button, [role="button"], [role="menuitem"]'));
  if (buttons.length >= 4 && buttons.length <= 12) {
    const emojiMatches = buttons.filter((b) => EMOTE_PICKER_LABEL_RX.test(getButtonLabel(b))).length;
    if (emojiMatches >= 4) return true;
  }

  return false;
}

export function findOpenContextPopovers(doc: Document): HTMLElement[] {
  const results: HTMLElement[] = [];
  const seen = new Set<HTMLElement>();

  // 1. All visible [role="menu"] popovers (conversation "..." menus AND message 3-dots menus)
  for (const menu of Array.from(doc.querySelectorAll<HTMLElement>('[role="menu"]'))) {
    if (menu.closest('[data-mui-popover-ghost="true"]')) continue;
    if (!isVisibleElement(menu, doc)) continue;
    if (seen.has(menu)) continue;
    seen.add(menu);
    results.push(menu);
  }

  // 2. Compact floating reaction / emote picker popovers (strictly outside [role="navigation"] and [role="main"])
  for (const dlg of Array.from(
    doc.querySelectorAll<HTMLElement>('[role="dialog"], [role="toolbar"]'),
  )) {
    if (dlg.closest('[data-mui-popover-ghost="true"]')) continue;
    if (dlg.closest('[role="navigation"]')) continue;
    if (!isVisibleElement(dlg, doc)) continue;
    if (!isReactionPopoverDialog(dlg)) continue;
    if (seen.has(dlg)) continue;
    seen.add(dlg);
    results.push(dlg);
  }

  // Deduplicate nested popovers (e.g. Facebook nests [role="toolbar"] inside [role="dialog"])
  // so we never tag or spawn two overlapping exit ghosts for the same emote picker!
  return results.filter(
    (el) => !results.some((other) => other !== el && other.contains(el)),
  );
}

function isMessageMoreOrReactTrigger(el: Element | null): HTMLElement | null {
  let curr = el instanceof HTMLElement ? el : el?.parentElement ?? null;
  let depth = 0;
  while (curr && depth < 5) {
    if (curr.tagName === 'BUTTON' || curr.getAttribute('role') === 'button') {
      if (
        matchesAny(curr, MORE_BUTTON_PATTERNS) ||
        matchesAny(curr, THREE_DOTS_PATTERNS) ||
        matchesAny(curr, REACT_BUTTON_PATTERNS)
      ) {
        return curr;
      }
      return null;
    }
    curr = curr.parentElement;
    depth++;
  }
  return null;
}

export function createContextMenuController(
  doc: Document,
  getSettings: () => PolishSettings,
): ContextMenuController {
  let started = false;
  let isSyntheticTrigger = false;
  let isSyntheticEscape = false;
  interface ExitGhostSnapshot {
    source: HTMLElement;
    clone: HTMLElement;
    expiresAt: number;
  }

  let lastOpenedTriggerBtn: HTMLElement | null = null;
  let lastOpenedTargetContainer: HTMLElement | null = null;
  let rightDownHadOpenPopover = false;
  let rightDownPrevTrigger: HTMLElement | null = null;
  let rightDownPrevContainer: HTMLElement | null = null;
  let rightDownAt = 0;
  let popoverObserver: MutationObserver | null = null;
  const pendingOpenTimers = new Set<ReturnType<typeof setTimeout>>();
  const pendingCleanupTimers = new Set<ReturnType<typeof setTimeout>>();
  const activeRevealedAnchors = new Set<HTMLElement>();
  const activeGhosts = new Set<HTMLElement>();
  const pendingExitGhosts = new Map<HTMLElement, ExitGhostSnapshot>();

  const clearOpenTimers = (): void => {
    for (const t of pendingOpenTimers) clearTimeout(t);
    pendingOpenTimers.clear();
  };

  const clearAllTimers = (): void => {
    clearOpenTimers();
    for (const t of pendingCleanupTimers) clearTimeout(t);
    pendingCleanupTimers.clear();
  };

  const clearGhosts = (): void => {
    pendingExitGhosts.clear();
    for (const g of activeGhosts) g.remove();
    activeGhosts.clear();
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
      void btn.offsetWidth;
    }
  };

  const captureExitGhostSnapshot = (popover: HTMLElement): ExitGhostSnapshot | null => {
    const rect = popover.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;

    const clone = popover.cloneNode(true) as HTMLElement;
    clone.removeAttribute('id');
    clone.removeAttribute('role');
    clone.removeAttribute('data-mui-emote-popover');
    clone.setAttribute('data-mui-popover-ghost', 'true');
    clone.setAttribute('aria-hidden', 'true');

    // Preserve Facebook's theme class (__fb-dark-mode / __fb-light-mode) so CSS variables
    // like --popover-background don't flash white when mounted directly on document.body!
    const themeHost = popover.closest<HTMLElement>('.__fb-dark-mode, .__fb-light-mode');
    if (themeHost) {
      if (themeHost.classList.contains('__fb-dark-mode')) {
        clone.classList.add('__fb-dark-mode');
      } else if (themeHost.classList.contains('__fb-light-mode')) {
        clone.classList.add('__fb-light-mode');
      }
    }

    // Strip ids, roles, and enter-animation tags on descendants so ghosts never replay pop-in or affect a11y
    for (const node of Array.from(
      clone.querySelectorAll<HTMLElement>('[id], [role], [data-mui-emote-popover]'),
    )) {
      node.removeAttribute('id');
      node.removeAttribute('role');
      node.removeAttribute('data-mui-emote-popover');
    }

    const computed = window.getComputedStyle(popover);
    clone.style.setProperty('box-sizing', 'border-box', 'important');
    clone.style.setProperty('left', `${Number(rect.left.toFixed(2))}px`, 'important');
    clone.style.setProperty('top', `${Number(rect.top.toFixed(2))}px`, 'important');
    clone.style.setProperty('right', 'auto', 'important');
    clone.style.setProperty('bottom', 'auto', 'important');
    clone.style.setProperty('width', `${Number(rect.width.toFixed(2))}px`, 'important');
    clone.style.setProperty('height', `${Number(rect.height.toFixed(2))}px`, 'important');
    clone.style.setProperty('transform', 'none', 'important');
    clone.style.setProperty('animation', 'none', 'important');
    if (computed.backgroundColor && computed.backgroundColor !== 'rgba(0, 0, 0, 0)') {
      clone.style.backgroundColor = computed.backgroundColor;
    }
    if (computed.borderRadius) clone.style.borderRadius = computed.borderRadius;
    if (computed.boxShadow) clone.style.boxShadow = computed.boxShadow;

    return {
      source: popover,
      clone,
      expiresAt: Date.now() + 180,
    };
  };

  const playExitGhost = (snapshot: ExitGhostSnapshot): void => {
    const { clone } = snapshot;
    (doc.body ?? doc.documentElement)?.appendChild(clone);
    activeGhosts.add(clone);

    void clone.offsetWidth;
    clone.setAttribute('data-mui-ghost-out', 'true');

    const cleanupTimer = setTimeout(() => {
      pendingCleanupTimers.delete(cleanupTimer);
      activeGhosts.delete(clone);
      clone.remove();
    }, GHOST_EXIT_MS);
    pendingCleanupTimers.add(cleanupTimer);
  };

  // Mount ghost ONLY once the real popover is actually gone/hidden so real popover + ghost
  // NEVER overlap on screen (eliminating double-shadow & blink flickers)!
  const flushPendingExitGhosts = (): void => {
    if (pendingExitGhosts.size === 0) return;
    const now = Date.now();
    for (const [source, snapshot] of Array.from(pendingExitGhosts.entries())) {
      const closed = !source.isConnected || !isVisibleElement(source, doc);
      if (closed) {
        pendingExitGhosts.delete(source);
        playExitGhost(snapshot);
      } else if (now >= snapshot.expiresAt) {
        pendingExitGhosts.delete(source);
      }
    }
  };

  const queueExitGhost = (popover: HTMLElement): void => {
    if (pendingExitGhosts.has(popover)) return;
    const snapshot = captureExitGhostSnapshot(popover);
    if (!snapshot) return;
    pendingExitGhosts.set(popover, snapshot);

    const expireTimer = setTimeout(() => {
      pendingCleanupTimers.delete(expireTimer);
      flushPendingExitGhosts();
      pendingExitGhosts.delete(popover);
    }, 190);
    pendingCleanupTimers.add(expireTimer);
  };

  const dispatchEscapeToClose = (popovers: HTMLElement[]): void => {
    isSyntheticEscape = true;
    try {
      const escInit: KeyboardEventInit = {
        key: 'Escape',
        code: 'Escape',
        keyCode: 27,
        which: 27,
        bubbles: true,
        cancelable: true,
      };
      for (const pop of popovers) {
        pop.dispatchEvent(new KeyboardEvent('keydown', escInit));
      }
      // Only dispatch Escape to activeElement if it belongs to one of the open popovers
      // (NEVER blast global Escape onto document.body/window indiscriminately, which can trigger
      // Messenger's scroll-to-bottom / composer-focus shortcut when scrolled up in a chat!)
      const active = doc.activeElement;
      if (active && popovers.some((p) => p.contains(active))) {
        active.dispatchEvent(new KeyboardEvent('keydown', escInit));
      }
      const stillOpen = popovers.some((p) => isVisibleElement(p, doc));
      if (stillOpen) {
        doc.body?.dispatchEvent(new KeyboardEvent('keydown', escInit));
      }
    } finally {
      isSyntheticEscape = false;
    }
  };

  const dismissOpenPopovers = (animate = true, skipTriggerFallback = false): boolean => {
    const openPopovers = findOpenContextPopovers(doc);
    if (openPopovers.length === 0) {
      clearRevealedAnchors();
      return false;
    }

    if (animate) {
      for (const pop of openPopovers) {
        queueExitGhost(pop);
      }
    }

    dispatchEscapeToClose(openPopovers);
    clearRevealedAnchors();

    // Fallback: if a Facebook button-owned popover ignored Escape, toggle its trigger button closed
    const prevTrigger = lastOpenedTriggerBtn;
    lastOpenedTriggerBtn = null;
    lastOpenedTargetContainer = null;
    if (!skipTriggerFallback && prevTrigger && prevTrigger.isConnected) {
      const stillOpen = openPopovers.some((p) => p.isConnected && isVisibleElement(p, doc));
      if (stillOpen && prevTrigger.getAttribute('aria-expanded') === 'true') {
        isSyntheticTrigger = true;
        try {
          prevTrigger.click();
        } finally {
          isSyntheticTrigger = false;
        }
      }
    }

    if (animate) {
      flushPendingExitGhosts();
    }

    return true;
  };

  const triggerNativeClick = (
    btn: HTMLElement,
    targetContainer: HTMLElement | null = null,
  ): void => {
    revealHiddenAncestors(btn);
    lastOpenedTriggerBtn = btn;
    lastOpenedTargetContainer = targetContainer;
    isSyntheticTrigger = true;
    try {
      const opts: MouseEventInit = { bubbles: true, cancelable: true, button: 0 };
      btn.dispatchEvent(new MouseEvent('pointerdown', opts));
      btn.dispatchEvent(new MouseEvent('pointerup', opts));
      btn.click();
    } finally {
      isSyntheticTrigger = false;
    }
  };

  const onDismissKeyDown = (event: KeyboardEvent): void => {
    if (isSyntheticEscape) return;
    if (event.key === 'Escape') {
      const openPopovers = findOpenContextPopovers(doc);
      for (const pop of openPopovers) {
        queueExitGhost(pop);
      }
      clearRevealedAnchors();
      lastOpenedTriggerBtn = null;
      lastOpenedTargetContainer = null;
      queueMicrotask(() => flushPendingExitGhosts());
    }
  };

  // Single-menu enforcement + reliable click-outside dismissal for ALL context menus
  // (including conversation "..." menus, emote pickers, AND message 3-dots menus!)
  const onDocumentPointerDownCapture = (event: MouseEvent): void => {
    if (isSyntheticTrigger) return;

    const target = event.target instanceof Element ? event.target : null;
    const openPopovers = findOpenContextPopovers(doc);

    // Track right-click down BEFORE Facebook's mousedown handler can close an open popover,
    // so the subsequent contextmenu event knows whether the user right-clicked the SAME target!
    if (event.button === 2) {
      if (openPopovers.length > 0 && (!target || !openPopovers.some((pop) => pop.contains(target)))) {
        rightDownHadOpenPopover = true;
        rightDownPrevTrigger = lastOpenedTriggerBtn;
        rightDownPrevContainer = lastOpenedTargetContainer;
        rightDownAt = Date.now();
        for (const pop of openPopovers) {
          queueExitGhost(pop);
        }
      } else {
        rightDownHadOpenPopover = false;
        rightDownPrevTrigger = null;
        rightDownPrevContainer = null;
      }
      return;
    }

    if (event.button !== 0) return;

    if (openPopovers.length === 0) {
      // Track manual clicks on message 3-dots or reaction triggers too!
      const trigger = isMessageMoreOrReactTrigger(target);
      if (trigger) {
        lastOpenedTriggerBtn = trigger;
        lastOpenedTargetContainer =
          trigger.closest<HTMLElement>(
            '[data-scope="messages_table"], [role="row"], [role="article"], article',
          ) ?? null;
      }
      return;
    }

    // Clicking an item INSIDE an open menu -> let Facebook execute it, then clean up revealed anchors
    if (target && openPopovers.some((pop) => pop.contains(target))) {
      const t = setTimeout(() => {
        pendingCleanupTimers.delete(t);
        clearRevealedAnchors();
      }, 100);
      pendingCleanupTimers.add(t);
      return;
    }

    // Clicking the SAME trigger button that opened the active menu -> queue exit ghost so it plays
    // the exact frame Facebook unmounts the popover (never overlapping while button is held down)
    const clickedTrigger = isMessageMoreOrReactTrigger(target);
    if (clickedTrigger && clickedTrigger === lastOpenedTriggerBtn) {
      for (const pop of openPopovers) {
        queueExitGhost(pop);
      }
      clearRevealedAnchors();
      lastOpenedTriggerBtn = null;
      lastOpenedTargetContainer = null;
      return;
    }

    // Clicking ANYWHERE outside (empty area, another chat, another message, or a DIFFERENT 3-dots button!)
    // -> Immediately close all currently open menus with smooth exit animation while letting the click proceed!
    dismissOpenPopovers(true, Boolean(clickedTrigger));
    if (clickedTrigger) {
      lastOpenedTriggerBtn = clickedTrigger;
      lastOpenedTargetContainer =
        clickedTrigger.closest<HTMLElement>(
          '[data-scope="messages_table"], [role="row"], [role="article"], article',
        ) ?? null;
    }
  };

  const scheduleFindAndClick = (
    hoverTargets: Array<HTMLElement | null>,
    finder: () => HTMLElement | null,
    initialDelayMs = 0,
    targetContainer: HTMLElement | null = null,
  ): void => {
    const runNow = (): void => {
      const immediate = finder();
      if (immediate) {
        triggerNativeClick(immediate, targetContainer);
        return;
      }

      for (const t of hoverTargets) dispatchHoverSignals(t);

      const attempt = (delayMs: number, isFinal: boolean): void => {
        const timer = setTimeout(() => {
          pendingOpenTimers.delete(timer);
          const found = finder();
          if (found) {
            triggerNativeClick(found, targetContainer);
          } else if (!isFinal) {
            for (const t of hoverTargets) dispatchHoverSignals(t);
            attempt(80, true);
          }
        }, delayMs);
        pendingOpenTimers.add(timer);
      };

      attempt(35, false);
    };

    if (initialDelayMs > 0) {
      const delayTimer = setTimeout(() => {
        pendingOpenTimers.delete(delayTimer);
        runNow();
      }, initialDelayMs);
      pendingOpenTimers.add(delayTimer);
    } else {
      runNow();
    }
  };

  const consumeRightDownContext = (): {
    hadPriorPopover: boolean;
    prevTrigger: HTMLElement | null;
    prevContainer: HTMLElement | null;
  } => {
    const openNow = findOpenContextPopovers(doc).length > 0;
    const recentRightDown = rightDownHadOpenPopover && Date.now() - rightDownAt < 300;
    const prevTrigger = openNow ? lastOpenedTriggerBtn : recentRightDown ? rightDownPrevTrigger : null;
    const prevContainer = openNow
      ? lastOpenedTargetContainer
      : recentRightDown
        ? rightDownPrevContainer
        : null;

    rightDownHadOpenPopover = false;
    rightDownPrevTrigger = null;
    rightDownPrevContainer = null;

    return {
      hadPriorPopover: openNow || recentRightDown,
      prevTrigger,
      prevContainer,
    };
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

    // 1. Right-click on a left-sidebar conversation row -> toggle/open native "..." menu
    const nav = target.closest<HTMLElement>('[role="navigation"]');
    if (nav) {
      const threadRow =
        target.closest<HTMLElement>('[role="row"]') ??
        target.closest<HTMLElement>('[data-mui-chat-card="true"]');
      if (threadRow && threadRow.querySelector('a[href*="/messages/"]')) {
        event.preventDefault();
        event.stopPropagation();

        clearOpenTimers();
        const { hadPriorPopover, prevTrigger, prevContainer } = consumeRightDownContext();
        const nextDots = findThreadMenuButton(threadRow);
        const isSameTarget =
          hadPriorPopover &&
          ((prevContainer !== null && prevContainer === threadRow) ||
            (prevTrigger !== null && nextDots !== null && prevTrigger === nextDots));

        const dismissedNow = dismissOpenPopovers(true);
        flushPendingExitGhosts();
        if (isSameTarget) {
          lastOpenedTriggerBtn = null;
          lastOpenedTargetContainer = null;
          return;
        }

        const anchor = threadRow.querySelector<HTMLElement>('a[href*="/messages/"]');
        scheduleFindAndClick(
          [threadRow, anchor],
          () => findThreadMenuButton(threadRow),
          dismissedNow || hadPriorPopover ? REOPEN_DELAY_MS : 0,
          threadRow,
        );
        return;
      }
    }

    // 2. Right-click on a message inside [role="main"] -> toggle/open native emote/reaction picker
    const main = target.closest<HTMLElement>('[role="main"]');
    if (main) {
      if (hasSelectedText()) return;
      if (isInsideChatHeaderOrComposer(main, target)) return;

      const nextReactBtn = findMessageReactButtonForTarget(main, target, event.clientY);
      const isMessageSurface = Boolean(
        target.closest(
          '[role="row"], [role="listitem"], [data-scope="messages_table"], [role="article"], article, [dir="auto"], [role="presentation"], img, video, svg',
        ) || nextReactBtn,
      );
      if (!isMessageSurface) return;

      event.preventDefault();
      event.stopPropagation();

      clearOpenTimers();
      const { hadPriorPopover, prevTrigger, prevContainer } = consumeRightDownContext();
      const msgContainer =
        target.closest<HTMLElement>(
          '[data-scope="messages_table"], [role="row"], [role="article"], article',
        ) ??
        nextReactBtn?.closest<HTMLElement>(
          '[data-scope="messages_table"], [role="row"], [role="article"], article',
        ) ??
        null;

      const isSameTarget =
        hadPriorPopover &&
        ((prevContainer !== null && msgContainer !== null && prevContainer === msgContainer) ||
          (prevTrigger !== null && nextReactBtn !== null && prevTrigger === nextReactBtn));

      const dismissedNow = dismissOpenPopovers(true);
      flushPendingExitGhosts();
      if (isSameTarget) {
        lastOpenedTriggerBtn = null;
        lastOpenedTargetContainer = null;
        return;
      }

      const hoverTargets = collectMessageHoverTargets(main, target);
      scheduleFindAndClick(
        hoverTargets,
        () => findMessageReactButtonForTarget(main, target, event.clientY),
        dismissedNow || hadPriorPopover ? REOPEN_DELAY_MS : 0,
        msgContainer,
      );
    }
  };

  // Tag compact reaction pickers on mount (strictly outer-most container, never nested children)
  // AND flush any queued exit ghosts the instant their source popover unmounts!
  const onPopoverMutations = (mutations: MutationRecord[]): void => {
    if (pendingExitGhosts.size > 0) {
      flushPendingExitGhosts();
    }
    for (const mut of mutations) {
      for (const node of Array.from(mut.addedNodes)) {
        if (!(node instanceof HTMLElement)) continue;
        if (node.getAttribute('data-mui-popover-ghost') === 'true') continue;
        if (node.closest('[data-mui-popover-ghost="true"]')) continue;
        const candidates = [
          node,
          ...Array.from(node.querySelectorAll<HTMLElement>('[role="dialog"], [role="toolbar"]')),
        ];
        for (const el of candidates) {
          const role = el.getAttribute('role');
          if ((role === 'dialog' || role === 'toolbar') && isReactionPopoverDialog(el)) {
            if (el.parentElement?.closest('[data-mui-emote-popover="true"]')) continue;
            if (el.getAttribute('data-mui-emote-popover') !== 'true') {
              el.setAttribute('data-mui-emote-popover', 'true');
            }
          }
        }
      }
    }
  };

  return {
    start() {
      if (started) return;
      started = true;
      doc.addEventListener('contextmenu', onContextMenuCapture, true);
      window.addEventListener('keydown', onDismissKeyDown, true);
      doc.addEventListener('pointerdown', onDocumentPointerDownCapture, true);
      if (doc.body && typeof MutationObserver !== 'undefined') {
        popoverObserver = new MutationObserver(onPopoverMutations);
        popoverObserver.observe(doc.body, { childList: true, subtree: true });
      }
    },

    destroy() {
      if (started) {
        doc.removeEventListener('contextmenu', onContextMenuCapture, true);
        window.removeEventListener('keydown', onDismissKeyDown, true);
        doc.removeEventListener('pointerdown', onDocumentPointerDownCapture, true);
        started = false;
      }
      popoverObserver?.disconnect();
      popoverObserver = null;
      lastOpenedTriggerBtn = null;
      lastOpenedTargetContainer = null;
      rightDownHadOpenPopover = false;
      rightDownPrevTrigger = null;
      rightDownPrevContainer = null;
      clearAllTimers();
      clearGhosts();
      clearRevealedAnchors();
    },
  };
}
