import { findActiveMainContainer, hasOpenFacebookDialogOrMenu } from '../messenger/domDetector';

export interface InstantTypeOptions {
  isEnabled: () => boolean;
}

export interface InstantTypeController {
  start: () => void;
  destroy: () => void;
}

const EDITABLE_ROLES = new Set(['textbox', 'searchbox', 'combobox']);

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

export function createInstantTypeController(
  doc: Document,
  options: InstantTypeOptions,
): InstantTypeController {
  let started = false;

  const onKeyDown = (event: KeyboardEvent): void => {
    if (!options.isEnabled()) return;
    if (event.defaultPrevented || event.isComposing) return;
    if (event.metaKey || event.ctrlKey || event.altKey) return;

    // Only redirect printable non-space keystrokes (never hijack Spacebar video pause/scroll or nav keys)
    if (event.key.length !== 1 || event.key === ' ') return;

    if (isEditableElement(doc.activeElement) || isEditableElement(event.target)) return;
    if (hasOpenFacebookDialogOrMenu(doc, null)) return;

    const composer = findChatComposer(doc);
    if (!composer || !composer.isConnected) return;

    composer.focus();
    moveCaretToEnd(doc, composer);
  };

  return {
    start() {
      if (started) return;
      started = true;
      doc.addEventListener('keydown', onKeyDown, true);
    },

    destroy() {
      if (!started) return;
      doc.removeEventListener('keydown', onKeyDown, true);
      started = false;
    },
  };
}
