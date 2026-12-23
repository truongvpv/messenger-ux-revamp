// SPDX-FileCopyrightText: 2026 Judas Desloria
// SPDX-License-Identifier: MIT

import { beforeEach, describe, expect, it } from 'vitest';
import { hasMessengerWorkspace } from '../../src/messenger/domDetector';

function size(el: Element, width = 300, height = 600): void {
  (el as HTMLElement).getBoundingClientRect = () =>
    ({
      x: 0,
      y: 0,
      left: 0,
      top: 0,
      width,
      height,
      right: width,
      bottom: height,
      toJSON: () => ({}),
    }) as DOMRect;
}

/** Gives every element in the page a size, as a laid-out page has. */
function lay(selector: string): void {
  document.querySelectorAll(selector).forEach((el) => size(el));
}

const WORKSPACE = `
  <div role="banner"><div role="navigation" aria-label="Facebook"><a href="/">Home</a></div></div>
  <div id="list" role="navigation" aria-label="Đoạn chat">
    <div role="grid"><div role="row"><a href="/messages/t/1/">Alice</a></div></div>
  </div>
  <div id="main" role="main"><div role="textbox"></div></div>`;

describe('messenger/domDetector: hasMessengerWorkspace', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('is true when the chat list and the conversation pane are on screen', () => {
    document.body.innerHTML = WORKSPACE;
    lay('#list, #main');
    expect(hasMessengerWorkspace(document)).toBe(true);
  });

  it('is still true under a dialog Facebook opens over it, which marks it aria-hidden', () => {
    document.body.innerHTML = `<div aria-hidden="true">${WORKSPACE}</div>
      <div role="dialog" aria-label="Post"><div role="main">Post</div></div>`;
    lay('#list, #main');
    expect(hasMessengerWorkspace(document)).toBe(true);
  });

  it('is true for the chat list found by its label alone (a conversation not loaded yet)', () => {
    document.body.innerHTML = `<div id="list" role="navigation" aria-label="Chats"></div><div id="main" role="main"></div>`;
    lay('#list, #main');
    expect(hasMessengerWorkspace(document)).toBe(true);
  });

  it('is false on a Facebook page that has no chat list', () => {
    document.body.innerHTML = `
      <div role="banner"><div role="navigation" aria-label="Facebook"><a href="/">Home</a></div></div>
      <div id="main" role="main">Feed</div>`;
    lay('#main, [role="navigation"]');
    expect(hasMessengerWorkspace(document)).toBe(false);
  });

  it('is false for a chat list in the top bar (it is inside the banner)', () => {
    document.body.innerHTML = `
      <div role="banner"><div id="list" role="navigation" aria-label="Chats">
        <a href="/messages/t/1/">Alice</a></div></div>
      <div id="main" role="main">Feed</div>`;
    lay('#list, #main');
    expect(hasMessengerWorkspace(document)).toBe(false);
  });

  it('is false while Messenger is kept in the page but hidden', () => {
    document.body.innerHTML = `<div id="cache" style="display: none">${WORKSPACE}</div>
      <div role="main" id="feed">Feed</div>`;
    lay('#list, #main, #feed');
    expect(hasMessengerWorkspace(document)).toBe(false);
  });

  it('is false when the chat list has no size (not laid out)', () => {
    document.body.innerHTML = WORKSPACE;
    lay('#main');
    expect(hasMessengerWorkspace(document)).toBe(false);
  });

  it('needs a visible conversation pane next to the list', () => {
    document.body.innerHTML = `<div id="list" role="navigation" aria-label="Chats"></div>`;
    lay('#list');
    expect(hasMessengerWorkspace(document)).toBe(false);
  });
});
