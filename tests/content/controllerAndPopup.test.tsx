import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, fireEvent, cleanup, waitFor } from '@testing-library/preact';
import { createPolishController } from '../../src/content/controller';
import { POLISH_STYLE_ID } from '../../src/polish/polishStyles';
import { saveLiveStatus, saveSettings } from '../../src/shared/settings';
import { PopupApp } from '../../src/popup/PopupApp';

type ChangeListener = (
  changes: Record<string, { oldValue?: unknown; newValue?: unknown }>,
  areaName: string,
) => void;

function installChromeMock() {
  const store: Record<string, unknown> = {};
  const listeners = new Set<ChangeListener>();
  vi.stubGlobal('chrome', {
    storage: {
      local: {
        async get(key?: string) {
          if (!key) return { ...store };
          return key in store ? { [key]: store[key] } : {};
        },
        async set(items: Record<string, unknown>) {
          const changes: Record<string, { oldValue?: unknown; newValue?: unknown }> = {};
          for (const [k, v] of Object.entries(items)) {
            changes[k] = { oldValue: store[k], newValue: v };
            store[k] = v;
          }
          for (const fn of listeners) fn(changes, 'local');
        },
      },
      onChanged: {
        addListener: (fn: ChangeListener) => listeners.add(fn),
        removeListener: (fn: ChangeListener) => listeners.delete(fn),
      },
    },
    tabs: {
      create: vi.fn(),
    },
  });
}

describe('content/controller & popup/PopupApp', () => {
  beforeEach(() => {
    installChromeMock();
    document.body.innerHTML = `
      <div role="navigation" aria-label="Đoạn chat">
        <div role="grid"><div role="row"><div><a href="/messages/t/1/"><span>Alice</span></a></div></div></div>
      </div>
      <div role="main">
        <div role="button" aria-label="Thông tin về cuộc trò chuyện">i</div>
      </div>
    `;
    document.documentElement.removeAttribute('data-mui-plus');
    document.getElementById(POLISH_STYLE_ID)?.remove();
    window.history.replaceState({}, '', '/messages/t/1/');
  });

  afterEach(() => {
    cleanup();
    document.getElementById(POLISH_STYLE_ID)?.remove();
    window.history.replaceState({}, '', '/');
  });

  it('applies Native+ attributes & styles on /messages*, updates live on settings change, and cleans up on leaving /messages', async () => {
    const ctrl = createPolishController(document);
    await ctrl.start();

    expect(document.documentElement.getAttribute('data-mui-plus')).toBe('on');
    expect(document.documentElement.getAttribute('data-mui-intensity')).toBe('medium');
    expect(document.getElementById(POLISH_STYLE_ID)).not.toBeNull();
    expect(document.querySelectorAll('[data-mui-chat-card="true"]')).toHaveLength(1);

    await saveSettings({ hoverIntensity: 'snappy', readingWidth: 'comfortable', chatFontSize: 115 });
    expect(document.documentElement.getAttribute('data-mui-intensity')).toBe('snappy');
    expect(document.documentElement.getAttribute('data-mui-reading-width')).toBe('comfortable');
    expect(document.documentElement.getAttribute('data-mui-font-scaled')).toBe('on');
    expect(document.documentElement.style.getPropertyValue('--mui-chat-font-scale')).toBe('1.15');

    // Leave /messages -> cleans up completely
    window.history.pushState({}, '', '/');
    expect(document.documentElement.getAttribute('data-mui-plus')).toBeNull();
    expect(document.documentElement.getAttribute('data-mui-reading-width')).toBeNull();
    expect(document.documentElement.getAttribute('data-mui-font-scaled')).toBeNull();
    expect(document.documentElement.style.getPropertyValue('--mui-chat-font-scale')).toBe('');
    expect(document.getElementById(POLISH_STYLE_ID)).toBeNull();

    ctrl.stop();
  });

  it('renders PopupApp with feature switches, hover intensity control, and live detection status', async () => {
    await saveLiveStatus({
      updatedAt: Date.now(),
      chatRowsCount: 17,
      infoButtonFound: true,
      rightSidebarOpen: false,
      isDark: true,
      activeConversationName: 'Phạm Hiếu',
    });

    const { getByText, getByLabelText, queryByText } = render(<PopupApp />);

    await waitFor(() => {
      expect(getByText('Messenger UX Revamp')).toBeTruthy();
      expect(getByText('Appearance')).toBeTruthy();
      expect(getByText('Reading & Privacy')).toBeTruthy();
      expect(getByText('Sidebars & Motion')).toBeTruthy();
      expect(getByText('Chat & Media')).toBeTruthy();
      expect(getByText('Hide')).toBeTruthy();
      expect(getByText('900px')).toBeTruthy();
      expect(getByText('760px')).toBeTruthy();
      expect(getByText('Chat font size')).toBeTruthy();
      expect(getByText('Rail hover tooltips')).toBeTruthy();
      expect(getByText('Instant type')).toBeTruthy();
      expect(getByText('Enter for newline')).toBeTruthy();
      expect(getByText('Confirm quick like')).toBeTruthy();
      expect(getByText('Media zoom & rotate')).toBeTruthy();
      expect(getByText('Off')).toBeTruthy();
    });
    expect(queryByText(/17 chats/i)).toBeNull();
    expect(queryByText(/Phạm Hiếu/i)).toBeNull();
    expect(queryByText(/\bPro\b/i)).toBeNull();

    // Reading width & Chat font size slider + Reset button work in the new categorized popup
    fireEvent.click(getByText('900px'));
    const fontSlider = getByLabelText('Chat font size') as HTMLInputElement;
    fireEvent.input(fontSlider, { target: { value: '120' } });
    await waitFor(() => {
      expect(getByText('120%')).toBeTruthy();
      expect(getByText('Reset')).toBeTruthy();
    });
    fireEvent.click(getByText('Reset'));
    await waitFor(() => {
      expect(getByText('100%')).toBeTruthy();
      expect(queryByText('Reset')).toBeNull();
    });

    const masterToggle = getByLabelText('Enable Messenger UX Revamp') as HTMLInputElement;
    expect(masterToggle.checked).toBe(true);
    fireEvent.click(masterToggle);
    await waitFor(() => {
      expect(masterToggle.checked).toBe(false);
    });

    // Hovering a feature row for 0.5s reveals its description tooltip, and leaving clears it
    vi.useFakeTimers();
    try {
      const instantTypeRow = getByText('Instant type').closest('label')!;
      fireEvent.mouseEnter(instantTypeRow);
      expect(document.querySelector('.popup-hover-tip')).toBeNull();
      vi.advanceTimersByTime(520);
      await Promise.resolve();
      expect(document.querySelector('.popup-hover-tip')?.textContent).toMatch(/message box/i);
      fireEvent.mouseLeave(instantTypeRow);
      await Promise.resolve();
      expect(document.querySelector('.popup-hover-tip')).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });
});
