import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { waitFor } from '@testing-library/preact';
import { createPolishController } from '../../src/content/controller';
import {
  createSettingsModalController,
  SETTINGS_MODAL_HOST_ID,
} from '../../src/polish/settingsModalController';
import { LIGHTBOX_MODAL_ID } from '../../src/polish/mediaLightboxController';
import { MSG_TOGGLE_SETTINGS_MODAL, PENDING_SETTINGS_OPEN_KEY } from '../../src/shared/messages';
import { POLISH_STYLE_ID } from '../../src/polish/polishStyles';

type StorageListener = (
  changes: Record<string, { oldValue?: unknown; newValue?: unknown }>,
  areaName: string,
) => void;

type RuntimeMessageListener = (
  message: unknown,
  sender: chrome.runtime.MessageSender,
  sendResponse: (response?: unknown) => void,
) => boolean | void;

function installChromeMock() {
  const store: Record<string, unknown> = {};
  const storageListeners = new Set<StorageListener>();
  const messageListeners = new Set<RuntimeMessageListener>();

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
          for (const fn of storageListeners) fn(changes, 'local');
        },
        async remove(key: string) {
          const oldValue = store[key];
          delete store[key];
          for (const fn of storageListeners) {
            fn({ [key]: { oldValue, newValue: undefined } }, 'local');
          }
        },
      },
      onChanged: {
        addListener: (fn: StorageListener) => storageListeners.add(fn),
        removeListener: (fn: StorageListener) => storageListeners.delete(fn),
      },
    },
    runtime: {
      id: 'test-ext-id',
      onMessage: {
        addListener: (fn: RuntimeMessageListener) => messageListeners.add(fn),
        removeListener: (fn: RuntimeMessageListener) => messageListeners.delete(fn),
      },
      sendMessage: vi.fn(),
    },
  });

  const dispatchRuntimeMessage = (message: unknown) => {
    let response: unknown;
    for (const fn of messageListeners) {
      fn(message, {} as chrome.runtime.MessageSender, (res) => {
        response = res;
      });
    }
    return response;
  };

  return { store, dispatchRuntimeMessage };
}

describe('polish/settingsModalController (Shadow DOM floating rounded menu)', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    document.getElementById(SETTINGS_MODAL_HOST_ID)?.remove();
    document.getElementById(LIGHTBOX_MODAL_ID)?.remove();
    document.getElementById(POLISH_STYLE_ID)?.remove();
    document.documentElement.removeAttribute('data-mui-plus');
    window.history.replaceState({}, '', '/messages/e2ee/t/12345/');
  });

  afterEach(() => {
    document.getElementById(SETTINGS_MODAL_HOST_ID)?.remove();
    document.getElementById(LIGHTBOX_MODAL_ID)?.remove();
    document.getElementById(POLISH_STYLE_ID)?.remove();
    document.documentElement.removeAttribute('data-mui-plus');
    window.history.replaceState({}, '', '/');
  });

  it('toggles an isolated rounded Shadow DOM modal on extension icon message, hides Open Messages on /messages, and closes on backdrop click or Escape', async () => {
    const { dispatchRuntimeMessage } = installChromeMock();
    const modal = createSettingsModalController(document);
    modal.start();

    expect(modal.isOpen()).toBe(false);
    const res = dispatchRuntimeMessage({ type: MSG_TOGGLE_SETTINGS_MODAL });
    expect(res).toEqual({ ok: true, open: true });
    expect(modal.isOpen()).toBe(true);

    const host = document.getElementById(SETTINGS_MODAL_HOST_ID)!;
    expect(host).not.toBeNull();
    expect(host.getAttribute('role')).toBe('dialog');
    expect(host.getAttribute('aria-modal')).toBe('true');

    const shadow = host.shadowRoot!;
    expect(shadow).not.toBeNull();
    expect(shadow.querySelector('style')?.textContent).toContain('--card-radius: 18;');

    await waitFor(() => {
      expect(shadow.querySelector('.popup-title')?.textContent).toBe('Messenger UX Revamp');
      const logo = shadow.querySelector('.title-line > svg.popup-logo');
      expect(logo?.nextElementSibling?.className).toBe('popup-title');
      expect(logo?.getAttribute('aria-hidden')).toBe('true');
      expect(shadow.querySelector('[aria-label="Close settings"]')).not.toBeNull();
    });
    // Already on /messages -> Open Messages button is omitted
    expect(shadow.querySelector('.ghost-btn')).toBeNull();

    // Clicking inside the card must keep modal open
    const card = shadow.querySelector<HTMLElement>('.mui-settings-card')!;
    card.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(modal.isOpen()).toBe(true);

    // If fullscreen Lightbox is mounted above settings, Escape lets Lightbox close first
    const fakeLightbox = document.createElement('div');
    fakeLightbox.id = LIGHTBOX_MODAL_ID;
    document.body.appendChild(fakeLightbox);
    document.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
    );
    expect(modal.isOpen()).toBe(true);
    fakeLightbox.remove();

    // Now Escape closes settings modal cleanly
    vi.useFakeTimers();
    try {
      document.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
      );
      expect(modal.isOpen()).toBe(false);
      vi.advanceTimersByTime(200);
      expect(document.getElementById(SETTINGS_MODAL_HOST_ID)).toBeNull();
    } finally {
      vi.useRealTimers();
    }

    // Reopen and close via backdrop pointerdown + click
    modal.open();
    expect(modal.isOpen()).toBe(true);
    const backdrop = document
      .getElementById(SETTINGS_MODAL_HOST_ID)!
      .shadowRoot!.querySelector<HTMLElement>('.mui-settings-backdrop')!;

    vi.useFakeTimers();
    try {
      backdrop.dispatchEvent(new Event('pointerdown', { bubbles: true }));
      backdrop.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
      expect(modal.isOpen()).toBe(false);
      vi.advanceTimersByTime(200);
      expect(document.getElementById(SETTINGS_MODAL_HOST_ID)).toBeNull();
    } finally {
      vi.useRealTimers();
    }

    modal.destroy();
  });

  it('opens and closes without a glide when More animation is off, and animates when it is on', async () => {
    installChromeMock();
    const modal = createSettingsModalController(document);
    modal.start();

    // Off: shown at once, flagged static, and removed at once on close (no 155ms close timer)
    document.documentElement.setAttribute('data-mui-more-anim', 'off');
    modal.open();
    const staticBackdrop = document
      .getElementById(SETTINGS_MODAL_HOST_ID)!
      .shadowRoot!.querySelector('.mui-settings-backdrop')!;
    expect(staticBackdrop.classList.contains('is-static')).toBe(true);
    expect(staticBackdrop.classList.contains('is-open')).toBe(true);
    modal.close();
    expect(document.getElementById(SETTINGS_MODAL_HOST_ID)).toBeNull();

    // On: keeps the glide, so the closing class is applied and the host stays until it ends
    document.documentElement.setAttribute('data-mui-more-anim', 'on');
    modal.open();
    const animatedBackdrop = document
      .getElementById(SETTINGS_MODAL_HOST_ID)!
      .shadowRoot!.querySelector('.mui-settings-backdrop')!;
    expect(animatedBackdrop.classList.contains('is-static')).toBe(false);
    modal.close();
    expect(document.getElementById(SETTINGS_MODAL_HOST_ID)).not.toBeNull();
    expect(animatedBackdrop.classList.contains('is-closing')).toBe(true);

    modal.destroy();
    document.documentElement.removeAttribute('data-mui-more-anim');
  });

  it('auto-opens when background worker saved a fresh pending open flag and clears it', async () => {
    const { store } = installChromeMock();
    store[PENDING_SETTINGS_OPEN_KEY] = Date.now();

    const modal = createSettingsModalController(document);
    modal.start();

    await waitFor(() => {
      expect(modal.isOpen()).toBe(true);
    });
    expect(store[PENDING_SETTINGS_OPEN_KEY]).toBeUndefined();

    modal.destroy();
  });

  it('stays open on Facebook Home and stays open even when disabling the master switch inside PolishController', async () => {
    const { dispatchRuntimeMessage } = installChromeMock();
    window.history.replaceState({}, '', '/');

    const ctrl = createPolishController(document);
    await ctrl.start();

    // Even on facebook.com/ (not /messages), clicking the extension icon opens the floating settings modal with "Open Messages"
    dispatchRuntimeMessage({ type: MSG_TOGGLE_SETTINGS_MODAL });
    const host = document.getElementById(SETTINGS_MODAL_HOST_ID)!;
    expect(host).not.toBeNull();

    const shadow = host.shadowRoot!;
    await waitFor(() => {
      expect(shadow.querySelector('.ghost-btn')?.textContent).toBe('Open Messages');
    });

    // Navigate into Messenger and disable master switch from inside the floating modal -> modal must remain open!
    window.history.pushState({}, '', '/messages/t/1/');
    expect(document.documentElement.getAttribute('data-mui-plus')).toBe('on');

    const toggle = shadow.querySelector<HTMLInputElement>(
      'input[aria-label="Enable Messenger UX Revamp"]',
    )!;
    await waitFor(() => {
      expect(toggle.disabled).toBe(false);
    });
    toggle.click();

    await waitFor(() => {
      expect(document.documentElement.getAttribute('data-mui-plus')).toBeNull();
    });
    expect(document.getElementById(SETTINGS_MODAL_HOST_ID)).not.toBeNull();

    ctrl.stop();
    expect(document.getElementById(SETTINGS_MODAL_HOST_ID)).toBeNull();
  });
});
