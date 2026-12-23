import { isInboxSwitcher } from '../messenger/site';

/** On messenger.com's icon column: 'collapsed' (icons only) or 'expanded' (icons and names). */
export const SWITCHER_STATE_ATTR = 'data-mui-switcher';

/** The column is 44px folded and 240px open. */
const FOLDED_BELOW = 100;
/** A smaller change is not the column being folded or opened. */
const MIN_SLIDE = 40;
// The chat list's own pace
const SLIDE_MS = 460;
const SLIDE_EASING = 'cubic-bezier(0.22, 1, 0.36, 1)';

export interface InboxSwitcherController {
  sync(): void;
  destroy(): void;
}

/**
 * messenger.com swaps its icon column between 44px and 240px at once. The inside is already laid out
 * at the new width, so sliding the column's own width uncovers it (or closes over it) cleanly.
 */
export function createInboxSwitcherController(
  doc: Document,
  options: { isAnimated: () => boolean },
): InboxSwitcherController {
  let nav: HTMLElement | null = null;
  let width = 0;
  let slide: Animation | null = null;
  let observer: ResizeObserver | null = null;

  const canSlide = (): boolean =>
    options.isAnimated() &&
    !doc.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  const onResize = (): void => {
    if (!nav || slide) return;
    const from = width;
    const to = nav.getBoundingClientRect().width;
    if (!to) return;
    width = to;
    nav.setAttribute(SWITCHER_STATE_ATTR, to < FOLDED_BELOW ? 'collapsed' : 'expanded');
    if (!from || Math.abs(to - from) < MIN_SLIDE || !canSlide() || !nav.animate) return;

    // Watching it while it slides would only report our own frames back
    observer?.unobserve(nav);
    const frame = (w: number): Keyframe => ({
      width: `${w}px`,
      minWidth: `${w}px`,
      maxWidth: `${w}px`,
      overflow: 'hidden',
    });
    slide = nav.animate([frame(from), frame(to)], { duration: SLIDE_MS, easing: SLIDE_EASING });
    slide.onfinish = endSlide;
  };

  const endSlide = (): void => {
    slide = null;
    if (nav) observer?.observe(nav);
  };

  // A click in the column mid-slide may turn it round: carry on from where it is now
  const onClick = (): void => {
    if (!nav || !slide) return;
    width = nav.getBoundingClientRect().width;
    slide.cancel();
    endSlide();
  };

  const detach = (): void => {
    slide?.cancel();
    slide = null;
    observer?.disconnect();
    observer = null;
    nav?.removeEventListener('click', onClick, true);
    nav?.removeAttribute(SWITCHER_STATE_ATTR);
    nav = null;
    width = 0;
  };

  const sync = (): void => {
    if (nav?.isConnected && isInboxSwitcher(nav)) return;
    const found = Array.from(doc.querySelectorAll<HTMLElement>('[role="navigation"]')).find(
      isInboxSwitcher,
    );
    detach();
    if (!found || typeof ResizeObserver === 'undefined') return;
    nav = found;
    nav.addEventListener('click', onClick, true);
    observer = new ResizeObserver(onResize);
    observer.observe(nav);
  };

  return { sync, destroy: detach };
}
