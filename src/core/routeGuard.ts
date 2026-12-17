export const ROUTE_BRIDGE_EVENT = 'mui-plus:route-change';

export function isMessengerMediaRoute(pathname: string): boolean {
  return (
    pathname === '/messenger_media' ||
    pathname.startsWith('/messenger_media/') ||
    pathname === '/messenger_video' ||
    pathname.startsWith('/messenger_video/')
  );
}

export function isMessagesRoute(pathname: string): boolean {
  return (
    pathname === '/messages' ||
    pathname.startsWith('/messages/') ||
    isMessengerMediaRoute(pathname)
  );
}

export interface RouteGuardCallbacks {
  onEnter: (pathname: string) => void;
  onLeave: () => void;
  onRouteChange?: (pathname: string) => void;
}

export interface RouteGuard {
  start: () => void;
  stop: () => void;
  isActive: () => boolean;
}

export function createRouteGuard(callbacks: RouteGuardCallbacks, pollMs = 500): RouteGuard {
  let started = false;
  let active = false;
  let lastPath = '';
  let origPushState: History['pushState'] | null = null;
  let origReplaceState: History['replaceState'] | null = null;
  let pollTimer: ReturnType<typeof setInterval> | null = null;

  const evaluate = (): void => {
    const currentPath = window.location.pathname;
    if (currentPath === lastPath && started) return;
    lastPath = currentPath;

    const shouldBeActive = isMessagesRoute(currentPath);
    if (shouldBeActive && !active) {
      active = true;
      callbacks.onEnter(currentPath);
    } else if (!shouldBeActive && active) {
      active = false;
      callbacks.onLeave();
    } else if (shouldBeActive && active) {
      callbacks.onRouteChange?.(currentPath);
    }
  };

  const onSignal = (): void => evaluate();

  return {
    start() {
      if (started) return;
      origPushState = window.history.pushState;
      origReplaceState = window.history.replaceState;

      window.history.pushState = function patchedPushState(...args) {
        const res = origPushState!.apply(this, args);
        evaluate();
        return res;
      };
      window.history.replaceState = function patchedReplaceState(...args) {
        const res = origReplaceState!.apply(this, args);
        evaluate();
        return res;
      };

      window.addEventListener('popstate', onSignal);
      window.addEventListener(ROUTE_BRIDGE_EVENT, onSignal);
      if (pollMs > 0) {
        pollTimer = setInterval(evaluate, pollMs);
      }

      lastPath = '';
      started = true;
      evaluate();
    },

    stop() {
      if (!started) return;
      if (origPushState) {
        window.history.pushState = origPushState;
        origPushState = null;
      }
      if (origReplaceState) {
        window.history.replaceState = origReplaceState;
        origReplaceState = null;
      }
      window.removeEventListener('popstate', onSignal);
      window.removeEventListener(ROUTE_BRIDGE_EVENT, onSignal);
      if (pollTimer !== null) {
        clearInterval(pollTimer);
        pollTimer = null;
      }
      started = false;
      active = false;
    },

    isActive() {
      return active;
    },
  };
}
