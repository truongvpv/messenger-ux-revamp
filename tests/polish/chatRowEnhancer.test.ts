// SPDX-FileCopyrightText: 2026 Judas Desloria
// SPDX-License-Identifier: MIT

import { describe, it, expect, beforeEach } from 'vitest';
import { createChatRowEnhancer } from '../../src/polish/chatRowEnhancer';

const CHAT_LIST_HTML = `
<div role="navigation" aria-label="Đoạn chat">
  <div role="grid" aria-label="Đoạn chat">
    <div role="row">
      <div class="card-wrapper">
        <a href="/messages/t/101/" aria-current="page">
          <span>Active Chat</span>
        </a>
      </div>
    </div>
    <div role="row">
      <div class="card-wrapper">
        <a href="/messages/t/202/">
          <span>Other Chat</span>
        </a>
      </div>
    </div>
  </div>
</div>
`;

describe('polish/chatRowEnhancer', () => {
  beforeEach(() => {
    document.body.innerHTML = CHAT_LIST_HTML;
    window.history.replaceState({}, '', '/messages/t/101/');
  });

  it('tags conversation cards without injecting any DOM nodes into Facebook React tree', () => {
    const enhancer = createChatRowEnhancer(document);
    const initialChildCounts = Array.from(document.querySelectorAll('.card-wrapper')).map(
      (el) => el.children.length,
    );

    enhancer.sync();

    const cards = Array.from(document.querySelectorAll<HTMLElement>('[data-mui-chat-card="true"]'));
    expect(cards).toHaveLength(2);
    expect(cards[0].getAttribute('data-mui-chat-active')).toBe('true');
    expect(cards[1].getAttribute('data-mui-chat-active')).toBe('false');

    // Zero DOM mutations inside React nodes
    const afterChildCounts = Array.from(document.querySelectorAll('.card-wrapper')).map(
      (el) => el.children.length,
    );
    expect(afterChildCounts).toEqual(initialChildCounts);

    enhancer.destroy();
    expect(document.querySelectorAll('[data-mui-chat-card="true"]')).toHaveLength(0);
  });

  it('sets cursor sheen CSS vars and tactile pressing attribute on pointerdown and clears on pointerup', () => {
    const enhancer = createChatRowEnhancer(document);
    enhancer.start();

    const otherCard = document.querySelectorAll<HTMLElement>('[data-mui-chat-card="true"]')[1];
    otherCard.getBoundingClientRect = () =>
      ({
        left: 10,
        top: 20,
        width: 300,
        height: 64,
        right: 310,
        bottom: 84,
        x: 10,
        y: 20,
        toJSON: () => ({}),
      }) as DOMRect;

    const downEvt = new MouseEvent('pointerdown', {
      bubbles: true,
      clientX: 160,
      clientY: 52,
    });
    otherCard.dispatchEvent(downEvt);

    expect(otherCard.getAttribute('data-mui-pressing')).toBe('true');
    expect(otherCard.style.getPropertyValue('--mui-px')).toBe('150px');
    expect(otherCard.style.getPropertyValue('--mui-py')).toBe('32px');

    window.dispatchEvent(new MouseEvent('pointerup', { bubbles: true }));
    expect(otherCard.getAttribute('data-mui-pressing')).toBeNull();

    enhancer.destroy();
  });
});
