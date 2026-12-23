// SPDX-FileCopyrightText: 2026 Judas Desloria
// SPDX-License-Identifier: MIT

import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  findActiveMainContainer,
  findActiveNavigation,
  findChatRowCards,
  findInfoButton,
  findRightSidebarContainer,
  isDarkTheme,
} from '../../src/messenger/domDetector';

const REALISTIC_VI_MESSENGER_HTML = `
<div id="mount_0_0_fb">
  <div role="banner" style="height:56px">Facebook Nav</div>
  <div class="layout-shell">
    <div role="navigation" aria-label="Đoạn chat">
      <div role="grid" aria-label="Đoạn chat">
        <div role="row">
          <div class="row-card">
            <a role="link" href="/messages/t/111/" aria-current="page">
              <div class="avatar-wrap">
                <img src="https://scontent.example.com/hieu.jpg" alt="" width="56" height="56" />
                <span>Đang hoạt động</span>
              </div>
              <div>
                <span>Phạm Hiếu</span>
                <span>Bạn: 👍 · 5 giờ</span>
              </div>
            </a>
          </div>
        </div>
        <div role="row">
          <div class="row-card">
            <a role="link" href="/messages/e2ee/t/222/">
              <div class="avatar-wrap">
                <img src="https://scontent.example.com/ftu.jpg" alt="" width="56" height="56" />
                <span>Đang hoạt động</span>
              </div>
              <div>
                <span>66B NGUYỄN SĨ SÁCH</span>
                <span>đcu thằng ốc đảo đã gửi một ... · 44 phút</span>
              </div>
            </a>
          </div>
        </div>
      </div>
    </div>

    <div role="main">
      <div class="chat-header">
        <a href="/pham.hieu/">
          <img src="https://scontent.example.com/hieu.jpg" width="40" height="40" />
          <span>Đang hoạt động</span>
          <h2>Phạm Hiếu</h2>
          <span>Hoạt động 9 giờ trước</span>
        </a>
        <div class="header-actions">
          <div role="button" aria-label="Bắt đầu gọi thoại">📞</div>
          <div role="button" aria-label="Bắt đầu gọi video">📹</div>
          <div role="button" aria-label="Thông tin về cuộc trò chuyện" aria-pressed="false">i</div>
        </div>
      </div>
      <div role="grid" aria-label="Tin nhắn">
        <div role="row">Hello</div>
      </div>
    </div>

    <div class="right-sidebar-panel" data-testid="right-sidebar">
      <div>
        <img src="https://scontent.example.com/hieu.jpg" width="80" height="80" />
        <span>Phạm Hiếu</span>
        <span>Hoạt động 9 giờ trước</span>
        <span>Được mã hóa đầu cuối</span>
      </div>
      <div>Thông tin về đoạn chat</div>
      <div>Tùy chỉnh đoạn chat</div>
      <div>File phương tiện và file</div>
      <div>Quyền riêng tư và hỗ trợ</div>
    </div>
  </div>
</div>
`;

describe('messenger/domDetector', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    document.body.style.backgroundColor = '';
    window.history.replaceState({}, '', '/messages/e2ee/t/111/');
  });

  it('finds all chat conversation row cards in the left navigation', () => {
    document.body.innerHTML = REALISTIC_VI_MESSENGER_HTML;
    const cards = findChatRowCards(document);
    expect(cards).toHaveLength(2);
    expect(cards[0].isActive).toBe(true);
    expect(cards[1].isActive).toBe(false);
  });

  it('finds the "i" info button in Vietnamese and English', () => {
    document.body.innerHTML = REALISTIC_VI_MESSENGER_HTML;
    const viBtn = findInfoButton(document);
    expect(viBtn).not.toBeNull();
    expect(viBtn?.getAttribute('aria-label')).toBe('Thông tin về cuộc trò chuyện');

    viBtn!.setAttribute('aria-label', 'Conversation information');
    expect(findInfoButton(document)).toBe(viBtn);
  });

  it('finds the real right sidebar panel container cleanly', () => {
    document.body.innerHTML = REALISTIC_VI_MESSENGER_HTML;
    const panel = findRightSidebarContainer(document);
    expect(panel).not.toBeNull();
    expect(panel?.getAttribute('data-testid')).toBe('right-sidebar');

    panel!.remove();
    expect(findRightSidebarContainer(document)).toBeNull();
  });

  it('detects dark mode vs light mode from computed background color', () => {
    document.body.style.backgroundColor = 'rgb(28, 30, 33)';
    expect(isDarkTheme(document)).toBe(true);

    document.body.style.backgroundColor = 'rgb(255, 255, 255)';
    expect(isDarkTheme(document)).toBe(false);
  });

  it('detects broadcast/community channel "i" button and right sidebar without composer', () => {
    document.body.innerHTML = `
      <div id="mount_0_0_fb">
        <div role="banner" style="height:56px">Nav</div>
        <div class="shell">
          <div role="navigation" aria-label="Đoạn chat">
            <a href="/messages/t/1210274197964775/" aria-current="page"><span>Hội anh em học dốt FTU</span></a>
          </div>
          <div role="main">
            <div class="chat-header">
              <h2>Hội anh em học dốt FTU</h2>
              <div role="button" aria-label="Thông tin về kênh" aria-pressed="true">i</div>
            </div>
            <div role="grid"><div role="row">Channel message</div></div>
          </div>
          <div class="channel-right-col" data-testid="channel-rs">
            <div><span>Thông tin về kênh</span></div>
            <div><span>File phương tiện, file và liên kết</span></div>
          </div>
        </div>
      </div>
    `;

    const infoBtn = findInfoButton(document);
    expect(infoBtn).not.toBeNull();
    expect(infoBtn?.getAttribute('aria-label')).toBe('Thông tin về kênh');

    const panel = findRightSidebarContainer(document);
    expect(panel).not.toBeNull();
    expect(panel?.getAttribute('data-testid')).toBe('channel-rs');
  });

  it('prefers the visible Messenger [role="main"] and thread-list [role="navigation"] when hidden Facebook Home routes stay mounted earlier in DOM', () => {
    window.history.replaceState({}, '', '/messages/e2ee/t/1350083663494209/');
    document.body.innerHTML = `
      <div id="mount_0_0_fb">
        <div role="banner">
          <div role="navigation" aria-label="Facebook"></div>
          <div role="navigation" aria-label="Account Controls and Settings"></div>
        </div>
        <div hidden id="cached-home-route">
          <div role="navigation" id="home-left-nav"></div>
          <div role="main" id="home-news-feed">
            <div role="grid"><div role="row">News feed post</div></div>
          </div>
        </div>
        <div id="messenger-route">
          <div role="navigation" id="messenger-nav" aria-label="Thread list">
            <div role="row">
              <a href="/messages/e2ee/t/1350083663494209/" aria-current="page"><span>Huy Lê</span></a>
            </div>
          </div>
          <div role="main" id="messenger-main" aria-hidden="false">
            <div class="header">
              <h2>Huy Lê</h2>
              <div role="button" id="msg-info-btn" aria-label="Conversation information">i</div>
            </div>
            <div role="log"><article>Encrypted message</article></div>
            <div role="textbox" contenteditable="true"></div>
          </div>
          <div id="messenger-rs">
            <div><span>Chat info</span></div>
            <div><span>Media, files and links</span></div>
          </div>
        </div>
      </div>
    `;

    expect(findActiveMainContainer(document)?.id).toBe('messenger-main');
    expect(findActiveNavigation(document)?.id).toBe('messenger-nav');
    expect(findInfoButton(document)?.id).toBe('msg-info-btn');
    expect(findRightSidebarContainer(document)?.id).toBe('messenger-rs');
    expect(findChatRowCards(document).map((r) => r.href)).toEqual([
      '/messages/e2ee/t/1350083663494209',
    ]);
  });
});

describe('findRightSidebarContainer cost', () => {
  it('does not run style checks on elements whose text or label already rules them out', () => {
    const countStyleReads = (extraNodes: number): number => {
      document.body.innerHTML = `
        <div role="main">
          <div role="log"><span>Hello</span></div>
          <div id="noise">${'<span>noise</span><button aria-label="Like">x</button>'.repeat(extraNodes)}</div>
        </div>
      `;
      const spy = vi.spyOn(window, 'getComputedStyle');
      findRightSidebarContainer(document);
      const reads = spy.mock.calls.length;
      spy.mockRestore();
      return reads;
    };

    expect(countStyleReads(200)).toBe(countStyleReads(0));
  });
});
