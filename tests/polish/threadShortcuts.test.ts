// SPDX-FileCopyrightText: 2026 Judas Desloria
// SPDX-License-Identifier: MIT

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createThreadShortcutController } from '../../src/polish/threadShortcutController';

describe('polish/threadShortcutController', () => {
  let enabled = true;
  let opened: string[] = [];
  let ctrl: ReturnType<typeof createThreadShortcutController>;

  beforeEach(() => {
    enabled = true;
    opened = [];
    window.history.replaceState({}, '', '/messages/t/2/');
    const rows = [1, 2, 3, 4]
      .map((n) => `<div role="row"><a href="/messages/t/${n}/"><span>Chat ${n}</span></a></div>`)
      .join('');
    document.body.innerHTML = `
      <div role="navigation" aria-label="Đoạn chat">
        <input type="search" id="search" />
        <div role="grid">${rows}</div>
      </div>
      <div role="main"><div role="textbox" contenteditable="true" id="composer"></div></div>
    `;
    // Facebook's router: clicking a row changes the route without reloading the page
    document.querySelectorAll('a').forEach((a) =>
      a.addEventListener('click', (e) => {
        e.preventDefault();
        opened.push(a.getAttribute('href')!);
        window.history.pushState({}, '', a.getAttribute('href')!);
      }),
    );
    ctrl = createThreadShortcutController(document, { isEnabled: () => enabled });
    ctrl.start();
  });

  afterEach(() => {
    ctrl.destroy();
    vi.useRealTimers();
    window.history.replaceState({}, '', '/');
  });

  const press = (
    code: string,
    init: KeyboardEventInit = {},
    target: EventTarget = document.getElementById('composer')!,
  ): KeyboardEvent => {
    const event = new KeyboardEvent('keydown', {
      code,
      key: code,
      altKey: true,
      bubbles: true,
      cancelable: true,
      ...init,
    });
    target.dispatchEvent(event);
    return event;
  };

  it('opens the chat below or above the current one', () => {
    press('ArrowDown');
    press('ArrowUp');
    expect(opened).toEqual(['/messages/t/3/', '/messages/t/2/']);
  });

  it('opens the nth chat in the list by physical digit key', () => {
    // macOS Option+4 types "¢", so only the key code identifies the digit
    const event = press('Digit4', { key: '¢' });
    expect(opened).toEqual(['/messages/t/4/']);
    expect(event.defaultPrevented).toBe(true);
  });

  it('stays put at both ends of the list and for numbers past it', () => {
    press('Digit1');
    press('ArrowUp');
    press('Digit4');
    press('ArrowDown');
    press('Digit9');
    expect(opened).toEqual(['/messages/t/1/', '/messages/t/4/']);
  });

  it('moves one more chat per press while Facebook is still switching', () => {
    document
      .querySelectorAll('a')
      .forEach((a) =>
        a.addEventListener('click', () => window.history.replaceState({}, '', '/messages/t/1/')),
      );
    window.history.replaceState({}, '', '/messages/t/1/');
    press('ArrowDown');
    press('ArrowDown');
    press('ArrowDown');
    expect(opened).toEqual(['/messages/t/2/', '/messages/t/3/', '/messages/t/4/']);
  });

  it('starts from the current chat again if the last switch never happened', () => {
    vi.useFakeTimers();
    document
      .querySelectorAll('a')
      .forEach((a) =>
        a.addEventListener('click', () => window.history.replaceState({}, '', '/messages/t/1/')),
      );
    window.history.replaceState({}, '', '/messages/t/1/');
    press('ArrowDown');
    vi.advanceTimersByTime(5000);
    press('ArrowDown');
    expect(opened).toEqual(['/messages/t/2/', '/messages/t/2/']);
  });

  it('does not race through chats while the key is held down', () => {
    press('ArrowDown');
    press('ArrowDown', { repeat: true });
    press('ArrowDown', { repeat: true });
    expect(opened).toEqual(['/messages/t/3/']);
  });

  it('skips rows that are not visible', () => {
    document.querySelectorAll<HTMLElement>('[role="row"]')[2].style.display = 'none';
    press('ArrowDown');
    expect(opened).toEqual(['/messages/t/4/']);
  });

  it('ignores other modifier combinations, AltGr and plain keys', () => {
    press('ArrowDown', { altKey: false });
    press('ArrowDown', { shiftKey: true });
    press('ArrowDown', { metaKey: true });
    press('Digit1', { ctrlKey: true });
    press('Numpad1');
    expect(opened).toEqual([]);
  });

  it('leaves the keys to search fields and open dialogs', () => {
    expect(press('ArrowDown', {}, document.getElementById('search')!).defaultPrevented).toBe(false);
    document.body.insertAdjacentHTML('beforeend', '<div role="dialog">Chuyển tiếp</div>');
    expect(press('ArrowDown').defaultPrevented).toBe(false);
    expect(opened).toEqual([]);
  });

  it('does nothing when turned off', () => {
    enabled = false;
    expect(press('ArrowDown').defaultPrevented).toBe(false);
    expect(opened).toEqual([]);
  });
});
