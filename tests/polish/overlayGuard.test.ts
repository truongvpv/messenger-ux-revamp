// SPDX-FileCopyrightText: 2026 Judas Desloria
// SPDX-License-Identifier: MIT

import { describe, it, expect, afterEach, vi } from 'vitest';
import { createContextMenuController } from '../../src/polish/contextMenuController';
import { isMessengerCovered } from '../../src/messenger/domDetector';
import { DEFAULT_SETTINGS } from '../../src/shared/settings';

function sizeDialog(width: number, height: number): void {
  const dialog = document.querySelector('[role="dialog"]')!;
  vi.spyOn(dialog, 'getBoundingClientRect').mockReturnValue({
    x: 0,
    y: 0,
    left: 0,
    top: 0,
    right: width,
    bottom: height,
    width,
    height,
    toJSON: () => ({}),
  });
}

/** A post opened over Messenger: it has its own menu, and Escape anywhere closes the whole post. */
const POST_OVER_CHAT = `
  <div role="main"></div>
  <div role="dialog"><div role="menu">menu</div><div role="button" id="comment">Comment</div></div>`;

describe('Messenger behind a Facebook dialog', () => {
  afterEach(() => {
    document.body.innerHTML = '';
    window.history.replaceState({}, '', '/');
  });

  it('counts as covered on a post address, or under a large dialog', () => {
    window.history.replaceState({}, '', '/messages/t/1/');
    document.body.innerHTML = POST_OVER_CHAT;
    sizeDialog(700, 600);
    expect(isMessengerCovered(document)).toBe(true);
    sizeDialog(320, 120);
    expect(isMessengerCovered(document)).toBe(false);
    window.history.replaceState({}, '', '/groups/1/posts/2/');
    expect(isMessengerCovered(document)).toBe(true);
  });

  it('never sends Escape into the page when a button of that post is pressed', () => {
    window.history.replaceState({}, '', '/groups/1/posts/2/');
    document.body.innerHTML = POST_OVER_CHAT;
    sizeDialog(700, 600);
    const ctrl = createContextMenuController(document, () => DEFAULT_SETTINGS);
    ctrl.start();
    const keys: string[] = [];
    const onKey = (e: KeyboardEvent): void => void keys.push(e.key);
    document.addEventListener('keydown', onKey, true);

    document
      .getElementById('comment')!
      .dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0 }));

    expect(keys).toEqual([]);
    document.removeEventListener('keydown', onKey, true);
    ctrl.destroy();
  });
});
