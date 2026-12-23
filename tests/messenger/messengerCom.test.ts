// @vitest-environment jsdom
// @vitest-environment-options { "url": "https://www.messenger.com/e2ee/t/111/" }
import { describe, it, expect, beforeEach } from 'vitest';
import { isMessagesRoute } from '../../src/core/routeGuard';
import {
  findActiveNavigation,
  findChatRowCards,
  findInfoButton,
  hasMessengerWorkspace,
} from '../../src/messenger/domDetector';

// The shape of messenger.com: an icon column that also links to chats, then the chat list
const PAGE = `
  <div id="left">
    <div role="navigation" aria-label="Inbox switcher">
      <a href="/t/111/?mw=chats">Chats</a><a href="/marketplace/t/222/?mw=m">Marketplace</a>
    </div>
    <div role="navigation" aria-label="Thread list">
      <div role="grid">
        <div role="row"><a href="/e2ee/t/111/">one</a></div>
        <div role="row"><a href="/t/333/">two</a></div>
        <div role="row"><a href="/c/444/t/555/">channel</a></div>
        <div role="row"><a href="https://www.facebook.com/">Facebook</a></div>
      </div>
    </div>
  </div>
  <div role="main">
    <div role="button" aria-label="Conversation information about Someone">i</div>
  </div>`;

describe('messenger.com', () => {
  beforeEach(() => {
    document.body.innerHTML = PAGE;
    for (const el of document.querySelectorAll<HTMLElement>('[role]')) {
      el.getBoundingClientRect = () => ({ width: 300, height: 600 }) as DOMRect;
    }
  });

  it('counts its conversation paths as Messenger, and not the sign-in or call pages', () => {
    for (const path of ['/t/1/', '/e2ee/t/1/', '/c/1/t/2/', '/marketplace/t/1/', '/new'])
      expect(isMessagesRoute(path), path).toBe(true);
    for (const path of ['/', '/login.php', '/groupcall/ROOM:1/', '/videocall/', '/tos'])
      expect(isMessagesRoute(path), path).toBe(false);
  });

  it('takes the chat list, not the icon column, and finds its rows', () => {
    expect(findActiveNavigation(document)?.getAttribute('aria-label')).toBe('Thread list');
    const rows = findChatRowCards(document);
    expect(rows.map((r) => r.href)).toEqual(['/e2ee/t/111', '/t/333', '/c/444/t/555']);
    expect(rows[0].isActive).toBe(true);
    expect(hasMessengerWorkspace(document)).toBe(true);
    expect(findInfoButton(document)).not.toBeNull();
  });
});
