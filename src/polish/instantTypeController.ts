import { isMessengerMediaRoute } from '../core/routeGuard';
import {
  findActiveMainContainer,
  findRightSidebarContainer,
  hasOpenFacebookDialogOrMenu,
} from '../messenger/domDetector';

export interface InstantTypeOptions {
  isEnabled: () => boolean;
  isClickToFocusEnabled?: () => boolean;
}

export interface InstantTypeController {
  start: () => void;
  destroy: () => void;
}

const EDITABLE_ROLES = new Set(['textbox', 'searchbox', 'combobox']);

const INTERACTIVE_SELECTOR = [
  'button',
  '[role="button"]',
  'a[href]',
  '[role="link"]',
  '[role="menuitem"]',
  '[role="tab"]',
  '[role="checkbox"]',
  '[role="switch"]',
  '[role="radio"]',
  '[role="option"]',
  '[role="slider"]',
  'summary',
  'label',
  'video',
  'audio',
  'iframe',
  '[aria-haspopup]',
  '[aria-expanded]',
  '[aria-pressed]',
  '[tabindex="0"]',
].join(', ');

const EXCLUDED_CONTEXT_SELECTOR = [
  '[role="navigation"]',
  '[role="banner"]',
  '[role="dialog"]',
  '[role="menu"]',
  '[role="listbox"]',
  '[role="tooltip"]',
  '[aria-modal="true"]',
  '[data-mui-right-sidebar="true"]',
  '[data-mui-chat-header="true"]',
  'header',
  '#mui-lightbox-modal',
  '#mui-settings-modal-host',
  '#mui-media-controls',
].join(', ');

const DRAG_THRESHOLD_PX = 6;

function isEditableElement(node: EventTarget | Element | null): boolean {
  if (!(node instanceof HTMLElement)) return false;
  const tag = node.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (node.isContentEditable || node.getAttribute('contenteditable') === 'true') return true;
  const role = node.getAttribute('role');
  if (role && EDITABLE_ROLES.has(role)) return true;
  if (node.closest('[contenteditable="true"], [role="textbox"], [role="combobox"], [role="searchbox"]')) {
    return true;
  }
  return false;
}

function isInteractiveClickTarget(target: Element, main: HTMLElement): boolean {
  if (target instanceof HTMLImageElement) return true;
  if (target.closest(INTERACTIVE_SELECTOR)) return true;

  // Guard against unlabeled Facebook clickable widgets (reaction chips, attachment cards, etc.)
  let curr: Element | null = target;
  for (let depth = 0; depth < 4 && curr && curr !== main; depth++) {
    const role = curr.getAttribute('role');
    if (role === 'row' || role === 'grid' || role === 'log' || curr.tagName === 'ARTICLE') {
      break;
    }
    if (curr instanceof HTMLElement) {
      if (curr.style.cursor === 'pointer' || window.getComputedStyle(curr).cursor === 'pointer') {
        return true;
      }
    }
    curr = curr.parentElement;
  }
  return false;
}

export function findChatComposer(doc: Document): HTMLElement | null {
  const main = findActiveMainContainer(doc);
  if (!main) return null;

  const candidates = Array.from(
    main.querySelectorAll<HTMLElement>('[role="textbox"][contenteditable="true"]'),
  );

  for (const el of candidates) {
    if (el.closest('[role="dialog"], [role="menu"], [role="navigation"]')) continue;
    if (el.getAttribute('aria-disabled') === 'true') continue;
    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden') continue;
    return el;
  }

  return null;
}

function moveCaretToEnd(doc: Document, el: HTMLElement): void {
  if (typeof window.getSelection !== 'function' || typeof doc.createRange !== 'function') return;
  try {
    const sel = window.getSelection();
    if (!sel) return;
    const range = doc.createRange();
    range.selectNodeContents(el);
    range.collapse(false);
    sel.removeAllRanges();
    sel.addRange(range);
  } catch {
    // Ignore selection errors on synthetic DOM nodes
  }
}

function focusComposerSafely(doc: Document, composer: HTMLElement): void {
  try {
    composer.focus({ preventScroll: true });
  } catch {
    composer.focus();
  }
  moveCaretToEnd(doc, composer);
}

export function createInstantTypeController(
  doc: Document,
  options: InstantTypeOptions,
): InstantTypeController {
  let started = false;
  let pointerDownX = 0;
  let pointerDownY = 0;
  let hasPointerDown = false;
  let hadSelectionOnDown = false;

  const isClickToFocusActive = (): boolean =>
    options.isClickToFocusEnabled ? options.isClickToFocusEnabled() : options.isEnabled();

  const onKeyDown = (event: KeyboardEvent): void => {
    if (!options.isEnabled()) return;
    if (event.defaultPrevented || event.isComposing) return;
    if (event.metaKey || event.ctrlKey || event.altKey) return;

    // Only redirect printable non-space keystrokes (never hijack Spacebar video pause/scroll or nav keys)
    if (event.key.length !== 1 || event.key === ' ') return;

    if (isEditableElement(doc.activeElement) || isEditableElement(event.target)) return;
    if (hasOpenFacebookDialogOrMenu(doc, findRightSidebarContainer(doc))) return;

    const composer = findChatComposer(doc);
    if (!composer || !composer.isConnected) return;

    focusComposerSafely(doc, composer);
  };

  const onPointerDown = (event: MouseEvent): void => {
    if (event.button !== 0) {
      hasPointerDown = false;
      return;
    }
    hasPointerDown = true;
    pointerDownX = event.clientX;
    pointerDownY = event.clientY;
    hadSelectionOnDown = Boolean(window.getSelection?.()?.toString().trim());
  };

  const onClick = (event: MouseEvent): void => {
    const moved =
      hasPointerDown &&
      (Math.abs(event.clientX - pointerDownX) > DRAG_THRESHOLD_PX ||
        Math.abs(event.clientY - pointerDownY) > DRAG_THRESHOLD_PX);
    const prevSelection = hadSelectionOnDown;
    hasPointerDown = false;
    hadSelectionOnDown = false;

    if (!isClickToFocusActive()) return;
    if (event.defaultPrevented || event.button !== 0) return;
    if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
    if (event.detail > 1 || moved || prevSelection) return;
    if (isMessengerMediaRoute(window.location.pathname)) return;

    // Never steal focus when the user selected text to copy
    if (window.getSelection?.()?.toString().trim()) return;

    const target = event.target instanceof Element ? event.target : null;
    if (!target) return;
    if (target.closest(EXCLUDED_CONTEXT_SELECTOR)) return;

    const main = target.closest<HTMLElement>('[role="main"]');
    if (!main || main !== findActiveMainContainer(doc)) return;

    const rightSidebar = findRightSidebarContainer(doc);
    if (rightSidebar && (target === rightSidebar || rightSidebar.contains(target))) return;

    if (isEditableElement(target)) return;
    if (isInteractiveClickTarget(target, main)) return;
    if (hasOpenFacebookDialogOrMenu(doc, rightSidebar)) return;

    const composer = findChatComposer(doc);
    if (!composer || !composer.isConnected) return;
    if (doc.activeElement === composer || (doc.activeElement && composer.contains(doc.activeElement))) {
      return;
    }

    focusComposerSafely(doc, composer);
  };

  return {
    start() {
      if (started) return;
      started = true;
      doc.addEventListener('keydown', onKeyDown, true);
      doc.addEventListener('pointerdown', onPointerDown, true);
      doc.addEventListener('click', onClick, false);
    },

    destroy() {
      if (!started) return;
      doc.removeEventListener('keydown', onKeyDown, true);
      doc.removeEventListener('pointerdown', onPointerDown, true);
      doc.removeEventListener('click', onClick, false);
      hasPointerDown = false;
      hadSelectionOnDown = false;
      started = false;
    },
  };
}
