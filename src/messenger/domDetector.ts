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

export function findChatRowCards(doc: Document): ChatRowCardRef[] {
  const nav =
    doc.querySelector<HTMLElement>('[role="navigation"] [role="grid"]')?.closest<HTMLElement>(
      '[role="navigation"]',
    ) ??
    doc.querySelector<HTMLElement>('[role="navigation"]') ??
    doc;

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

export function isInfoButtonElement(el: Element | null): boolean {
  if (!el) return false;
  const label = el.getAttribute('aria-label') ?? el.getAttribute('title') ?? '';
  return label.length > 0 && INFO_BUTTON_PATTERNS.some((rx) => rx.test(label));
}

export function findInfoButton(doc: Document): HTMLElement | null {
  const main = doc.querySelector<HTMLElement>('[role="main"]') ?? doc;
  const buttons = Array.from(main.querySelectorAll<HTMLElement>('button, [role="button"]'));

  for (const btn of buttons) {
    if (isInfoButtonElement(btn)) {
      return btn;
    }
  }

  if (main !== doc) {
    const allButtons = Array.from(doc.querySelectorAll<HTMLElement>('button, [role="button"]'));
    for (const btn of allButtons) {
      if (isInfoButtonElement(btn)) {
        return btn;
      }
    }
  }

  return null;
}

export function findRightSidebarContainer(doc: Document): HTMLElement | null {
  const main = doc.querySelector<HTMLElement>('[role="main"]');
  const nav = doc.querySelector<HTMLElement>('[role="navigation"]');
  const infoBtn = findInfoButton(doc);
  const messageGrid = main?.querySelector<HTMLElement>('[role="grid"]') ?? null;
  const composer =
    main?.querySelector<HTMLElement>('[role="textbox"][contenteditable="true"]') ?? null;

  const candidates = Array.from(doc.querySelectorAll<HTMLElement>('span, div, h2, h3, button'));
  let anchorNode: HTMLElement | null = null;

  for (const el of candidates) {
    if (el.children.length > 0) continue;
    if (nav && nav.contains(el)) continue;
    if (messageGrid && messageGrid.contains(el)) continue;
    if (el.closest('[role="dialog"], [role="menu"]')) continue;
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

  if (!anchorNode) return null;

  // Walk up to the outermost column container of the right sidebar WITHOUT engulfing:
  // - [role="navigation"] (left chats list)
  // - [role="main"] itself
  // - the chat message grid, composer, or the "i" button (handles both sibling-of-main AND nested-inside-main FB layouts!)
  let current: HTMLElement | null = anchorNode;
  let best: HTMLElement = anchorNode;

  while (current && current !== doc.body && current !== doc.documentElement) {
    if (
      current === main ||
      (main && current.contains(main)) ||
      (nav && current.contains(nav)) ||
      (messageGrid && current.contains(messageGrid)) ||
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

export function hasOpenFacebookDialogOrMenu(
  doc: Document,
  sidebarEl: HTMLElement | null,
): boolean {
  const overlays = Array.from(
    doc.querySelectorAll<HTMLElement>('[role="dialog"], [role="menu"], [aria-modal="true"]'),
  );
  for (const el of overlays) {
    if (sidebarEl && (el === sidebarEl || sidebarEl.contains(el))) continue;
    if (el.contains(sidebarEl)) continue;
    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden') continue;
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
  const main = doc.querySelector<HTMLElement>('[role="main"]');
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
