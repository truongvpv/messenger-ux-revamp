// SPDX-FileCopyrightText: 2026 Judas Desloria
// SPDX-License-Identifier: MIT

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRouteGuard } from '../../src/core/routeGuard';

describe('core/routeGuard: Messenger on screen under another address', () => {
  let present: boolean;
  const onEnter = vi.fn();
  const onLeave = vi.fn();
  const onRouteChange = vi.fn();
  let guard: ReturnType<typeof createRouteGuard>;

  beforeEach(() => {
    vi.useFakeTimers();
    window.history.replaceState({}, '', '/messages/t/1/');
    present = true;
    guard = createRouteGuard(
      { onEnter, onLeave, onRouteChange, isWorkspacePresent: () => present },
      250,
    );
  });

  afterEach(() => {
    guard.stop();
    vi.useRealTimers();
    onEnter.mockReset();
    onLeave.mockReset();
    onRouteChange.mockReset();
    window.history.replaceState({}, '', '/');
  });

  it('stays on when a post dialog changes the address but Messenger is still under it', () => {
    guard.start();
    expect(onEnter).toHaveBeenCalledTimes(1);

    window.history.pushState({}, '', '/groups/1/posts/2/');
    vi.advanceTimersByTime(2000);
    expect(guard.isActive()).toBe(true);
    expect(onLeave).not.toHaveBeenCalled();
    expect(onEnter).toHaveBeenCalledTimes(1);
    expect(onRouteChange).toHaveBeenCalledWith('/groups/1/posts/2/');

    // closing the dialog goes back to the conversation: still no flicker, no second mount
    window.history.pushState({}, '', '/messages/t/1/');
    expect(onLeave).not.toHaveBeenCalled();
    expect(onEnter).toHaveBeenCalledTimes(1);
  });

  it('turns on for Messenger shown at an address that is not a Messenger one', () => {
    window.history.replaceState({}, '', '/marketplace/inbox/');
    present = false;
    guard.start();
    expect(guard.isActive()).toBe(false);
    present = true;
    vi.advanceTimersByTime(250);
    expect(guard.isActive()).toBe(true);
    expect(onEnter).toHaveBeenCalledWith('/marketplace/inbox/');
  });

  it('leaves a Messenger address at once when Messenger is not on screen any more', () => {
    guard.start();
    present = false;
    window.history.pushState({}, '', '/');
    expect(guard.isActive()).toBe(false);
    expect(onLeave).toHaveBeenCalledTimes(1);
  });

  it('lets go only after Messenger has been gone for a few polls, not for a moment', () => {
    guard.start();
    window.history.pushState({}, '', '/groups/1/posts/2/');
    expect(guard.isActive()).toBe(true);

    present = false;
    vi.advanceTimersByTime(250); // one poll without it
    expect(guard.isActive()).toBe(true);
    present = true; // it came back
    vi.advanceTimersByTime(250);
    present = false;
    vi.advanceTimersByTime(250);
    vi.advanceTimersByTime(250);
    expect(guard.isActive()).toBe(true);
    vi.advanceTimersByTime(250);
    expect(guard.isActive()).toBe(false);
    expect(onLeave).toHaveBeenCalledTimes(1);
  });

  it('does not report a route change on every poll', () => {
    guard.start();
    window.history.pushState({}, '', '/groups/1/posts/2/');
    onRouteChange.mockClear();
    vi.advanceTimersByTime(2000);
    expect(onRouteChange).not.toHaveBeenCalled();
  });
});
