export interface ChatRowCardRef {
  card: HTMLElement;
  anchor: HTMLAnchorElement;
  href: string;
  isActive: boolean;
}

export interface ActiveConversationInfo {
  name: string;
  status: string;
  avatarUrl?: string;
  isOnline: boolean;
  isE2EE: boolean;
  profileHref?: string;
}

const INFO_BUTTON_PATTERNS = [
  /thông tin về cuộc trò chuyện/i,
  /thông tin về đoạn chat/i,
  /thông tin đoạn chat/i,
  /thông tin về kênh/i,
  /thông tin kênh/i,
  /thông tin về cộng đồng/i,
  /thông tin cộng đồng/i,
  /đóng thông tin/i,
  /mở thông tin/i,
  /conversation information/i,
  /close conversation information/i,
  /channel information/i,
  /channel info/i,
  /community information/i,
  /community info/i,
  /close channel/i,
  /close community/i,
  /chat info/i,
];

const INFO_BUTTON_OPEN_LABEL_PATTERNS = [
  /đóng thông tin/i,
  /close conversation/i,
  /close chat/i,
  /close channel/i,
  /close community/i,
];

const RIGHT_SIDEBAR_SECTION_PATTERNS = [
  /thông tin về đoạn chat/i,
  /thông tin về kênh/i,
  /thông tin về cộng đồng/i,
  /tùy chỉnh đoạn chat/i,
  /tùy chọn nhóm/i,
  /thành viên trong đoạn chat/i,
  /quản trị viên kênh/i,
  /file phương tiện và file/i,
  /file phương tiện,\s*file/i,
  /quyền riêng tư và hỗ trợ/i,
  /xem tin nhắn đã ghim/i,
  /chat info/i,
  /channel info/i,
  /community info/i,
  /channel admins?/i,
  /customize chat/i,
  /group options/i,
  /chat members/i,
  /media,?\s*files/i,
  /privacy\s*&?\s*support/i,
];

const STATUS_NOISE_PATTERNS = [
  /^đang hoạt động$/i,
  /^active now$/i,
  /^hoạt động\s+.+\s+trước$/i,
  /^active\s+.+\s+ago$/i,
  /^được mã hóa đầu cuối$/i,
  /^end-to-end encrypted$/i,
  /^đã tắt thông báo$/i,
  /^muted$/i,
];

function isStatusNoise(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed) return true;
  return STATUS_NOISE_PATTERNS.some((rx) => rx.test(trimmed));
}

function isStatusLine(text: string): boolean {
  const trimmed = text.trim();
  return (
    /^đang hoạt động$/i.test(trimmed) ||
    /^active now$/i.test(trimmed) ||
    /^hoạt động\s+.+/i.test(trimmed) ||
    /^active\s+.+/i.test(trimmed)
  );
}

function normalizePath(href: string): string {
  const m = href.match(/\/messages(?:\/e2ee)?\/t\/[^/?#]+/);
  return m ? m[0].replace(/\/+$/, '') : '';
}

const CHAT_NAV_LABEL_RX = /^(đoạn chat|chats|thread list|danh sách đoạn chat)$/i;

export function isElementCssOrAttrHidden(el: Element): boolean {
  if (!el.isConnected) return true;
  if (el.closest('[hidden]')) return true;

  let curr: Element | null = el;
  const docEl = el.ownerDocument?.documentElement;
  while (curr && curr !== docEl) {
    if (curr instanceof HTMLElement) {
      if (curr.hidden || curr.style.display === 'none' || curr.style.visibility === 'hidden') {
        return true;
      }
      const style = window.getComputedStyle(curr);
      if (style.display === 'none' || style.visibility === 'hidden') {
        return true;
      }
    }
    curr = curr.parentElement;
  }
  return false;
}

export function isElementHiddenInDom(el: Element): boolean {
  if (isElementCssOrAttrHidden(el)) return true;
  return Boolean(el.closest('[aria-hidden="true"]'));
}

/**
 * Resolves the currently active Messenger `[role="main"]` container.
 * During Facebook Comet SPA transitions (e.g. facebook.com/ -> facebook.com/messages/),
 * Facebook keeps the previous route's hidden `[role="main"]` mounted FIRST in DOM order,
 * so `doc.querySelector('[role="main"]')` would otherwise return the hidden News Feed!
 */
export function findActiveMainContainer(doc: Document): HTMLElement | null {
  const mains = Array.from(doc.querySelectorAll<HTMLElement>('[role="main"]'));
  if (mains.length === 0) return null;
  if (mains.length === 1) return mains[0];

  let best: { el: HTMLElement; score: number } | null = null;
  for (let idx = 0; idx < mains.length; idx++) {
    const el = mains[idx];
    const cssHidden = isElementCssOrAttrHidden(el);
    const ariaHidden = Boolean(el.closest('[aria-hidden="true"]'));
    const rect = el.getBoundingClientRect();
    const hasArea = rect.width > 0 && rect.height > 0;

    let score = idx;
    if (!cssHidden) score += 1000;
    if (!ariaHidden) score += 500;
    if (hasArea) score += 400;
    if (el.querySelector('[role="textbox"][contenteditable="true"], [role="textbox"]')) {
      score += 250;
    }
    if (el.querySelector('[role="log"], [data-scope="messages_table"]')) {
      score += 150;
    }
    const buttons = Array.from(el.querySelectorAll<HTMLElement>('button, [role="button"]'));
    if (buttons.some((btn) => isInfoButtonElement(btn))) {
      score += 150;
    }

    if (!best || score > best.score) {
      best = { el, score };
    }
  }

  return best?.el ?? mains[mains.length - 1];
}

/**
 * Resolves the active Messenger thread-list `[role="navigation"]`, skipping top-banner navs
 * (`aria-label="Facebook"`, `"Account Controls and Settings"`) and hidden cached Home navs.
 */
export function findActiveNavigation(doc: Document): HTMLElement | null {
  const allNavs = Array.from(doc.querySelectorAll<HTMLElement>('[role="navigation"]'));
  if (allNavs.length === 0) return null;

  const nonBannerNavs = allNavs.filter((nav) => !nav.closest('[role="banner"], [role="main"]'));
  const candidates =
    nonBannerNavs.length > 0
      ? nonBannerNavs
      : allNavs.filter((nav) => !nav.closest('[role="main"]'));
  if (candidates.length === 0) return null;
  if (candidates.length === 1) return candidates[0];

  let best: { el: HTMLElement; score: number } | null = null;
  for (let idx = 0; idx < candidates.length; idx++) {
    const nav = candidates[idx];
    const cssHidden = isElementCssOrAttrHidden(nav);
    const ariaHidden = Boolean(nav.closest('[aria-hidden="true"]'));
    const rect = nav.getBoundingClientRect();
    const hasArea = rect.width > 0 && rect.height > 0;
    const label = (nav.getAttribute('aria-label') ?? '').trim();

    let score = idx;
    if (!cssHidden) score += 1000;
    if (!ariaHidden) score += 500;
    if (hasArea) score += 400;
    if (
      nav.querySelector(
        'a[href*="/messages/t/"], a[href*="/messages/e2ee/t/"], a[href*="/messages/c/"]',
      )
    ) {
      score += 350;
    }
    if (label && CHAT_NAV_LABEL_RX.test(label)) {
      score += 250;
    }
    if (nav.querySelector('[role="grid"]')) {
      score += 150;
    }
    if (nav.querySelector('input[type="search"], input[role="combobox"]')) {
      score += 100;
    }

    if (!best || score > best.score) {
      best = { el: nav, score };
    }
  }

  return best?.el ?? candidates[candidates.length - 1];
}

export function findChatRowCards(doc: Document): ChatRowCardRef[] {
  const nav = findActiveNavigation(doc) ?? doc;

  const anchors = Array.from(
    nav.querySelectorAll<HTMLAnchorElement>(
      'a[href*="/messages/t/"], a[href*="/messages/e2ee/t/"]',
    ),
  );

  const currentPath = normalizePath(window.location.pathname);
  const seenCards = new Set<HTMLElement>();
  const results: ChatRowCardRef[] = [];

  for (const anchor of anchors) {
    if (anchor.closest('[role="main"]')) continue;
    const href = anchor.getAttribute('href') ?? '';
    const normHref = normalizePath(href);
    if (!normHref) continue;

    const row = anchor.closest<HTMLElement>('[role="row"]');
    let card: HTMLElement = anchor;
    if (row) {
      const elementChildren = Array.from(row.children).filter(
        (c): c is HTMLElement => c instanceof HTMLElement,
      );
      // Only unwrap to a single child if it wraps the entire row (including any sibling "..." button);
      // otherwise tag `row` itself so the "..." button never falls behind a sibling stacking context!
      if (elementChildren.length === 1 && elementChildren[0].contains(anchor)) {
        card = elementChildren[0];
      } else {
        card = row;
      }
    }

    if (seenCards.has(card)) continue;
    seenCards.add(card);

    const isActive =
      anchor.getAttribute('aria-current') === 'page' ||
      anchor.getAttribute('aria-selected') === 'true' ||
      (currentPath.length > 0 && normHref === currentPath);

    results.push({ card, anchor, href: normHref, isActive });
  }

  return results;
}

const RIGHT_SIDEBAR_BACK_LABEL_RX = /^(quay lại|back)\b/i;

function isElementRenderedForSidebar(el: HTMLElement, doc: Document): boolean {
  if (isElementCssOrAttrHidden(el)) return false;
  // When a modal opens, Facebook sets aria-hidden="true" on the background app wrapper even though
  // the right sidebar stays visibly rendered behind the overlay. Keep it when it still has layout size;
  // only reject aria-hidden elements that are actually unrendered (0x0) in a real browser.
  if (el.closest('[aria-hidden="true"]')) {
    const bodyW = doc.body?.getBoundingClientRect().width ?? 0;
    if (bodyW > 0) {
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) return false;
    }
  }
  return true;
}

export function isInfoButtonElement(el: Element | null): boolean {
  if (!el) return false;
  // Never mistake an accordion button inside the right sidebar (e.g. "Thông tin về đoạn chat" / "Chat info")
  // for the top-right "(i)" header toggle button!
  if (el.closest('[data-mui-right-sidebar="true"]')) return false;
  const visibleText = el.textContent?.trim() ?? '';
  if (visibleText.length > 0 && RIGHT_SIDEBAR_SECTION_PATTERNS.some((rx) => rx.test(visibleText))) {
    return false;
  }
  const label = el.getAttribute('aria-label') ?? el.getAttribute('title') ?? '';
  return label.length > 0 && INFO_BUTTON_PATTERNS.some((rx) => rx.test(label));
}

export function findInfoButton(doc: Document): HTMLElement | null {
  const main = findActiveMainContainer(doc) ?? doc;
  const buttons = Array.from(main.querySelectorAll<HTMLElement>('button, [role="button"]'));

  for (const btn of buttons) {
    if (isInfoButtonElement(btn) && !isElementCssOrAttrHidden(btn)) {
      return btn;
    }
  }
  for (const btn of buttons) {
    if (isInfoButtonElement(btn)) {
      return btn;
    }
  }

  if (main !== doc) {
    const allButtons = Array.from(doc.querySelectorAll<HTMLElement>('button, [role="button"]'));
    for (const btn of allButtons) {
      if (isInfoButtonElement(btn) && !isElementCssOrAttrHidden(btn)) {
        return btn;
      }
    }
    for (const btn of allButtons) {
      if (isInfoButtonElement(btn)) {
        return btn;
      }
    }
  }

  return null;
}

function walkUpToRightSidebarColumn(
  anchorNode: HTMLElement,
  doc: Document,
  boundaries: {
    main: HTMLElement | null;
    nav: HTMLElement | null;
    messageGrid: HTMLElement | null;
    messageLog: HTMLElement | null;
    composer: HTMLElement | null;
    infoBtn: HTMLElement | null;
  },
): HTMLElement {
  const { main, nav, messageGrid, messageLog, composer, infoBtn } = boundaries;
  let current: HTMLElement | null = anchorNode;
  let best: HTMLElement = anchorNode;

  while (current && current !== doc.body && current !== doc.documentElement) {
    if (
      current === main ||
      (main && current.contains(main)) ||
      (nav && current.contains(nav)) ||
      (messageGrid && current.contains(messageGrid)) ||
      (messageLog && current.contains(messageLog)) ||
      (composer && current.contains(composer)) ||
      (infoBtn && current.contains(infoBtn)) ||
      current.getAttribute('role') === 'banner'
    ) {
      break;
    }
    best = current;
    current = current.parentElement;
  }

  return best;
}

function isValidRightSidebarColumn(
  el: HTMLElement,
  doc: Document,
  boundaries: {
    main: HTMLElement | null;
    nav: HTMLElement | null;
    messageGrid: HTMLElement | null;
    messageLog: HTMLElement | null;
    composer: HTMLElement | null;
    infoBtn: HTMLElement | null;
  },
): boolean {
  const { main, nav, messageGrid, messageLog, composer, infoBtn } = boundaries;
  if (!el.isConnected) return false;
  if (!isElementRenderedForSidebar(el, doc)) return false;
  if (el === main || (main && el.contains(main))) return false;
  if (nav && (el === nav || el.contains(nav) || nav.contains(el))) return false;
  if (messageGrid && (el === messageGrid || el.contains(messageGrid) || messageGrid.contains(el))) {
    return false;
  }
  if (messageLog && (el === messageLog || el.contains(messageLog) || messageLog.contains(el))) {
    return false;
  }
  if (composer && (el === composer || el.contains(composer) || composer.contains(el))) return false;
  if (infoBtn && (el === infoBtn || el.contains(infoBtn))) return false;
  if (el.closest('[role="dialog"], [role="menu"], [role="banner"]')) return false;
  if (el.children.length === 0 || (el.textContent?.trim().length ?? 0) === 0) return false;

  const state = el.getAttribute('data-mui-sidebar-state');
  const isAnimating =
    state === 'pre-enter' || state === 'entering' || state === 'pre-close' || state === 'closing';
  const bodyW = doc.body?.getBoundingClientRect().width ?? 0;
  if (bodyW > 0 && !isAnimating) {
    const rect = el.getBoundingClientRect();
    if (rect.width < 200 || rect.width > 560 || rect.height < 200) return false;
  }

  return true;
}

function getChatColumnReferenceRect(
  boundaries: {
    messageGrid: HTMLElement | null;
    messageLog: HTMLElement | null;
    composer: HTMLElement | null;
    infoBtn: HTMLElement | null;
  },
): DOMRect | null {
  for (const el of [
    boundaries.messageLog,
    boundaries.messageGrid,
    boundaries.composer,
    boundaries.infoBtn,
  ]) {
    if (!el) continue;
    const rect = el.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) return rect;
  }
  return null;
}

export function findRightSidebarContainer(doc: Document): HTMLElement | null {
  const main = findActiveMainContainer(doc);
  const nav = findActiveNavigation(doc);
  const infoBtn = findInfoButton(doc);
  const messageGrid = main?.querySelector<HTMLElement>('[role="grid"]') ?? null;
  const messageLog = main?.querySelector<HTMLElement>('[role="log"]') ?? null;
  const composer =
    main?.querySelector<HTMLElement>('[role="textbox"][contenteditable="true"]') ?? null;
  const boundaries = { main, nav, messageGrid, messageLog, composer, infoBtn };

  // Tier 1: Primary match via top-level right-sidebar section headings ("Thông tin về đoạn chat", "Chat info", etc.)
  const candidates = Array.from(doc.querySelectorAll<HTMLElement>('span, div, h2, h3, button'));
  let anchorNode: HTMLElement | null = null;

  for (const el of candidates) {
    if (el.children.length > 0) continue;
    if (!isElementRenderedForSidebar(el, doc)) continue;
    if (nav && nav.contains(el)) continue;
    if (messageGrid && messageGrid.contains(el)) continue;
    if (messageLog && messageLog.contains(el)) continue;
    if (el.closest('[role="dialog"], [role="menu"], [role="banner"]')) continue;
    const text = el.textContent?.trim() ?? '';
    if (
      text.length > 0 &&
      text.length < 48 &&
      RIGHT_SIDEBAR_SECTION_PATTERNS.some((rx) => rx.test(text))
    ) {
      anchorNode = el;
      break;
    }
  }

  if (anchorNode) {
    return walkUpToRightSidebarColumn(anchorNode, doc, boundaries);
  }

  const infoState = infoBtn ? isInfoButtonOpen(infoBtn) : null;

  // Tier 2: Sticky preservation when the user navigates into any right-sidebar sub-panel
  // (e.g. "← Thông báo đã đọc", "← File phương tiện, file và liên kết", "← Tìm kiếm...")
  // where Facebook swaps the inner content in-place inside the same outer right-sidebar column.
  const existing = doc.querySelector<HTMLElement>('[data-mui-right-sidebar="true"]');
  if (
    existing &&
    infoState !== false &&
    isValidRightSidebarColumn(existing, doc, boundaries)
  ) {
    return existing;
  }

  // Tier 3a: Fresh sub-panel column containing a Back ("Quay lại" / "Back ...") button to the right of the chat column
  const bodyW = doc.body?.getBoundingClientRect().width ?? 0;
  const chatRefRect = bodyW > 0 ? getChatColumnReferenceRect(boundaries) : null;
  const backButtons = Array.from(doc.querySelectorAll<HTMLElement>('button, [role="button"]'));
  for (const btn of backButtons) {
    if (!isElementRenderedForSidebar(btn, doc)) continue;
    if (nav && nav.contains(btn)) continue;
    if (messageGrid && messageGrid.contains(btn)) continue;
    if (messageLog && messageLog.contains(btn)) continue;
    if (
      btn.closest(
        '[role="dialog"], [role="menu"], [role="banner"], header, [data-mui-chat-header="true"], [data-mui-left-column="true"]',
      )
    ) {
      continue;
    }
    const label = (btn.getAttribute('aria-label') ?? btn.getAttribute('title') ?? '').trim();
    if (!label || !RIGHT_SIDEBAR_BACK_LABEL_RX.test(label)) continue;

    const col = walkUpToRightSidebarColumn(btn, doc, boundaries);
    if (!isValidRightSidebarColumn(col, doc, boundaries)) continue;
    if (col.querySelector('header, [data-mui-chat-header="true"]')) continue;
    if (chatRefRect) {
      const colRect = col.getBoundingClientRect();
      if (colRect.left < chatRefRect.right - 24) continue;
    } else if (infoState === false) {
      continue;
    }
    return col;
  }

  // Tier 3b: Structural right-hand sibling column fallback when the "(i)" info button explicitly reports open
  if (infoState === true && main && chatRefRect) {
    const chatAnchor = messageLog ?? messageGrid ?? composer ?? infoBtn;
    let curr: HTMLElement | null = chatAnchor?.parentElement ?? null;
    while (curr && curr !== doc.body && curr !== doc.documentElement) {
      const siblings = Array.from(curr.children).filter(
        (c): c is HTMLElement => c instanceof HTMLElement && (!chatAnchor || !c.contains(chatAnchor)),
      );
      for (const sib of siblings) {
        if (!isValidRightSidebarColumn(sib, doc, boundaries)) continue;
        const sibRect = sib.getBoundingClientRect();
        if (sibRect.left >= chatRefRect.right - 24) {
          return sib;
        }
      }
      if (curr === main) break;
      curr = curr.parentElement;
    }
  }

  return null;
}

export function hasOpenFacebookDialogOrMenu(
  doc: Document,
  sidebarEl: HTMLElement | null,
): boolean {
  const overlays = Array.from(
    doc.querySelectorAll<HTMLElement>('[role="dialog"], [role="menu"], [aria-modal="true"]'),
  );
  for (const el of overlays) {
    if (el.closest('[data-mui-popover-ghost="true"]')) continue;
    if (sidebarEl && (el === sidebarEl || sidebarEl.contains(el))) continue;
    if (el.contains(sidebarEl)) continue;
    if (isElementCssOrAttrHidden(el)) continue;
    return true;
  }
  return false;
}

export function isInfoButtonOpen(el: Element | null): boolean | null {
  if (!el) return null;
  const pressed = el.getAttribute('aria-pressed') ?? el.getAttribute('aria-expanded');
  if (pressed === 'true') return true;
  if (pressed === 'false') return false;
  const label = el.getAttribute('aria-label') ?? el.getAttribute('title') ?? '';
  if (label && INFO_BUTTON_OPEN_LABEL_PATTERNS.some((rx) => rx.test(label))) {
    return true;
  }
  return null;
}

export function isRightSidebarOpen(doc: Document): boolean {
  if (findRightSidebarContainer(doc) !== null) return true;
  const infoBtn = findInfoButton(doc);
  if (infoBtn && isInfoButtonOpen(infoBtn) === true) {
    return true;
  }
  return false;
}

function getHeaderRegion(doc: Document): HTMLElement | null {
  const main = findActiveMainContainer(doc);
  if (!main) return null;

  const explicitHeader = main.querySelector<HTMLElement>('header');
  if (explicitHeader) return explicitHeader;

  const infoBtn = findInfoButton(doc);
  if (infoBtn && main.contains(infoBtn)) {
    let curr: HTMLElement | null = infoBtn.parentElement;
    while (curr && curr !== main) {
      if (curr.querySelector('h1, h2, h3, a[href], img')) {
        return curr;
      }
      curr = curr.parentElement;
    }
  }

  const grid = main.querySelector('[role="grid"]');
  for (const child of Array.from(main.children)) {
    if (child instanceof HTMLElement && (!grid || !child.contains(grid))) {
      return child;
    }
  }
  return null;
}

export function extractActiveConversationInfo(
  doc: Document,
  pathname: string = window.location.pathname,
): ActiveConversationInfo {
  const isE2EE = pathname.includes('/messages/e2ee/');
  const header = getHeaderRegion(doc);
  let name = '';
  let status = '';
  let avatarUrl: string | undefined;
  let profileHref: string | undefined;
  let isOnline = false;

  if (header) {
    const imgs = Array.from(header.querySelectorAll<HTMLImageElement>('img'));
    const avatarImg = imgs.find((img) => {
      const w = Number(img.getAttribute('width') ?? 0);
      return w === 0 || w >= 24;
    });
    avatarUrl = avatarImg?.getAttribute('src') || undefined;

    const profileLink = header.querySelector<HTMLAnchorElement>('a[href]');
    profileHref = profileLink?.getAttribute('href') || undefined;

    const heading = header.querySelector('h1, h2, h3, [role="heading"]');
    const headingText = heading?.textContent?.trim() ?? '';
    if (headingText && !isStatusNoise(headingText)) {
      name = headingText;
    }

    const leaves = Array.from(header.querySelectorAll('span, div, a'))
      .filter((el) => el.children.length === 0)
      .map((el) => el.textContent?.trim() ?? '')
      .filter(Boolean);

    for (const text of leaves) {
      if (/^đang hoạt động$/i.test(text) || /^active now$/i.test(text)) {
        isOnline = true;
        if (!status) status = text;
        continue;
      }
      if (isStatusLine(text)) {
        status = text;
        continue;
      }
      if (!name && !isStatusNoise(text) && text.length <= 80) {
        name = text;
      }
    }
  }

  if (!name || !avatarUrl) {
    const activeRow = findChatRowCards(doc).find((r) => r.isActive);
    if (activeRow) {
      if (!avatarUrl) {
        avatarUrl =
          activeRow.anchor.querySelector<HTMLImageElement>('img')?.getAttribute('src') || undefined;
      }
      if (!name) {
        const leaves = Array.from(activeRow.anchor.querySelectorAll('span, div'))
          .filter((el) => el.children.length === 0)
          .map((el) => el.textContent?.trim() ?? '')
          .filter(Boolean);
        for (const text of leaves) {
          if (/^đang hoạt động$/i.test(text) || /^active now$/i.test(text)) {
            isOnline = true;
            continue;
          }
          if (!isStatusNoise(text)) {
            name = text;
            break;
          }
        }
      }
    }
  }

  return {
    name: name || 'Conversation',
    status: status || (isOnline ? 'Đang hoạt động' : ''),
    avatarUrl,
    isOnline,
    isE2EE,
    profileHref,
  };
}

export function isDarkTheme(doc: Document): boolean {
  const candidates = [doc.body, doc.documentElement].filter(Boolean) as HTMLElement[];
  for (const el of candidates) {
    const bg = window.getComputedStyle(el).backgroundColor;
    const match = bg.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/);
    if (!match) continue;
    const alpha = match[4] !== undefined ? Number.parseFloat(match[4]) : 1;
    if (alpha === 0) continue;
    const r = Number.parseInt(match[1], 10);
    const g = Number.parseInt(match[2], 10);
    const b = Number.parseInt(match[3], 10);
    const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    return luminance < 0.5;
  }
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? true;
}
