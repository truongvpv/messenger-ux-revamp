// SPDX-FileCopyrightText: 2026 Judas Desloria
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';
import {
  CHAT_NAV_LABEL_RX,
  INFO_BUTTON_OPEN_LABEL_PATTERNS,
  INFO_BUTTON_PATTERNS,
  RIGHT_SIDEBAR_BACK_LABEL_RX,
  RIGHT_SIDEBAR_SECTION_PATTERNS,
} from '../../src/messenger/domDetector';
import { CHATS_HEADING_RX } from '../../src/polish/leftSidebarController';
import { SEARCH_BACK_BTN_RX } from '../../src/polish/leftSearchOverlay';

const matchesAny = (patterns: RegExp[], label: string): boolean =>
  patterns.some((rx) => rx.test(label));

/**
 * Facebook words these labels differently in every language. Vietnamese and English were checked
 * against the real site; the others are best-effort and still need confirming on Facebook in that
 * language (see docs/LOCALES.md). A label that does not match only means a feature stays inactive.
 */
const LOCALES = [
  {
    name: 'Vietnamese',
    info: 'Thông tin về đoạn chat',
    closeInfo: 'Đóng thông tin',
    section: 'Tùy chỉnh đoạn chat',
    back: 'Quay lại',
    chats: 'Đoạn chat',
    searchBack: 'Đóng tìm kiếm',
  },
  {
    name: 'English',
    info: 'Conversation information',
    closeInfo: 'Close conversation information',
    section: 'Customize chat',
    back: 'Back',
    chats: 'Chats',
    searchBack: 'Close search',
  },
  {
    name: 'Spanish',
    info: 'Información de la conversación',
    closeInfo: 'Cerrar información de la conversación',
    section: 'Personalizar chat',
    back: 'Atrás',
    chats: 'Chats',
    searchBack: 'Cerrar búsqueda',
  },
  {
    name: 'French',
    info: 'Informations sur la discussion',
    closeInfo: 'Fermer les informations sur la discussion',
    section: 'Personnaliser la discussion',
    back: 'Retour',
    chats: 'Discussions',
    searchBack: 'Fermer la recherche',
  },
  {
    name: 'German',
    info: 'Chatinformationen',
    closeInfo: 'Chatinformationen schließen',
    section: 'Chat anpassen',
    back: 'Zurück',
    chats: 'Chats',
    searchBack: 'Suche schließen',
  },
  {
    name: 'Portuguese',
    info: 'Informações da conversa',
    closeInfo: 'Fechar informações da conversa',
    section: 'Personalizar conversa',
    back: 'Voltar',
    chats: 'Conversas',
    searchBack: 'Fechar pesquisa',
  },
  {
    name: 'Italian',
    info: 'Informazioni sulla chat',
    closeInfo: 'Chiudi informazioni sulla chat',
    section: 'Personalizza chat',
    back: 'Indietro',
    chats: 'Chat',
    searchBack: 'Chiudi ricerca',
  },
  {
    name: 'Indonesian',
    info: 'Info chat',
    closeInfo: 'Tutup info chat',
    section: 'Sesuaikan chat',
    back: 'Kembali',
    chats: 'Chat',
    searchBack: 'Tutup pencarian',
  },
] as const;

describe('messenger labels by language', () => {
  describe.each(LOCALES)('$name', (l) => {
    it('recognises the conversation info button', () => {
      expect(matchesAny(INFO_BUTTON_PATTERNS, l.info)).toBe(true);
    });
    it('recognises the info button when it is open', () => {
      expect(matchesAny(INFO_BUTTON_OPEN_LABEL_PATTERNS, l.closeInfo)).toBe(true);
    });
    it('recognises a right sidebar section heading', () => {
      expect(matchesAny(RIGHT_SIDEBAR_SECTION_PATTERNS, l.section)).toBe(true);
    });
    it('recognises the Back button of a sidebar sub-panel', () => {
      expect(RIGHT_SIDEBAR_BACK_LABEL_RX.test(l.back)).toBe(true);
    });
    it('recognises the chat list navigation and its heading', () => {
      expect(CHAT_NAV_LABEL_RX.test(l.chats)).toBe(true);
      expect(CHATS_HEADING_RX.test(l.chats)).toBe(true);
    });
    it('recognises the button that leaves search', () => {
      expect(SEARCH_BACK_BTN_RX.test(l.searchBack)).toBe(true);
    });
  });

  describe('does not mistake other controls for them', () => {
    const others = [
      'Send',
      'Gửi',
      'Like',
      'Enviar',
      'Envoyer',
      'Senden',
      'Voice call',
      'Gọi thoại',
      'Attach a file',
      'Search Messenger',
      'Tìm kiếm trên Messenger',
      'Notifications',
      'Menu',
      'New message',
      'Settings',
    ];

    it.each(others)('"%s" is not an info button, section, back or heading label', (label) => {
      expect(matchesAny(INFO_BUTTON_PATTERNS, label)).toBe(false);
      expect(matchesAny(INFO_BUTTON_OPEN_LABEL_PATTERNS, label)).toBe(false);
      expect(matchesAny(RIGHT_SIDEBAR_SECTION_PATTERNS, label)).toBe(false);
      expect(RIGHT_SIDEBAR_BACK_LABEL_RX.test(label)).toBe(false);
      expect(CHAT_NAV_LABEL_RX.test(label)).toBe(false);
      expect(CHATS_HEADING_RX.test(label)).toBe(false);
    });
  });
});
