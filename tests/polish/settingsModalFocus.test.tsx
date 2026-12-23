// SPDX-FileCopyrightText: 2026 Judas Desloria
// SPDX-License-Identifier: MIT

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { waitFor } from '@testing-library/preact';
import {
  createSettingsModalController,
  SETTINGS_MODAL_HOST_ID,
  type SettingsModalController,
} from '../../src/polish/settingsModalController';

function installChromeMock() {
  vi.stubGlobal('chrome', {
    storage: {
      local: {
        async get() {
          return {};
        },
        async set() {},
        async remove() {},
      },
    },
  });
}

/** Controls a keyboard user can reach with Tab, in document order. */
function tabStops(shadow: ShadowRoot): HTMLElement[] {
  return Array.from(
    shadow.querySelectorAll<HTMLElement>('a[href], button, input, select, textarea, [tabindex]'),
  ).filter((el) => !(el as HTMLButtonElement).disabled && el.tabIndex >= 0);
}

function pressTab(target: HTMLElement, shiftKey = false): KeyboardEvent {
  const event = new KeyboardEvent('keydown', {
    key: 'Tab',
    shiftKey,
    bubbles: true,
    composed: true,
    cancelable: true,
  });
  target.dispatchEvent(event);
  return event;
}

describe('polish/settingsModalController: keyboard focus', () => {
  let modal: SettingsModalController;

  async function openModal() {
    modal.open();
    const host = document.getElementById(SETTINGS_MODAL_HOST_ID)!;
    const shadow = host.shadowRoot!;
    await waitFor(() => {
      expect(shadow.querySelector('.popup-title')).not.toBeNull();
      expect(tabStops(shadow).length).toBeGreaterThan(3);
    });
    return { host, shadow };
  }

  beforeEach(() => {
    installChromeMock();
    document.body.innerHTML = '<button id="opener">Open settings</button>';
    modal = createSettingsModalController(document);
    modal.start();
  });

  afterEach(() => {
    modal.destroy();
    document.body.innerHTML = '';
  });

  it('moves focus into the dialog when it opens', async () => {
    document.getElementById('opener')!.focus();
    const { host, shadow } = await openModal();

    expect(document.activeElement).toBe(host);
    expect(shadow.activeElement?.classList.contains('mui-settings-card')).toBe(true);
  });

  it('keeps Tab inside the dialog: from the last control it wraps to the first', async () => {
    const { shadow } = await openModal();
    const stops = tabStops(shadow);
    const last = stops[stops.length - 1];
    last.focus();

    const event = pressTab(last);
    expect(event.defaultPrevented).toBe(true);
    expect(shadow.activeElement).toBe(stops[0]);
  });

  it('keeps Shift+Tab inside the dialog: from the first control it wraps to the last', async () => {
    const { shadow } = await openModal();
    const stops = tabStops(shadow);
    stops[0].focus();

    const event = pressTab(stops[0], true);
    expect(event.defaultPrevented).toBe(true);
    expect(shadow.activeElement).toBe(stops[stops.length - 1]);
  });

  it('sends Shift+Tab from the dialog itself to the last control', async () => {
    const { shadow } = await openModal();
    const stops = tabStops(shadow);
    const card = shadow.querySelector<HTMLElement>('.mui-settings-card')!;
    card.focus();

    const event = pressTab(card, true);
    expect(event.defaultPrevented).toBe(true);
    expect(shadow.activeElement).toBe(stops[stops.length - 1]);
  });

  it('leaves Tab alone between two controls so the browser moves focus normally', async () => {
    const { shadow } = await openModal();
    const stops = tabStops(shadow);
    stops[1].focus();

    expect(pressTab(stops[1]).defaultPrevented).toBe(false);
    expect(pressTab(stops[1], true).defaultPrevented).toBe(false);
  });

  it('gives focus back to the element that had it before the dialog opened', async () => {
    const opener = document.getElementById('opener')!;
    opener.focus();
    await openModal();

    modal.close(true);
    expect(document.getElementById(SETTINGS_MODAL_HOST_ID)).toBeNull();
    expect(document.activeElement).toBe(opener);
  });

  it('does not pull focus away from where the user moved it after closing started', async () => {
    const opener = document.getElementById('opener')!;
    opener.focus();
    await openModal();

    const other = document.createElement('input');
    document.body.appendChild(other);
    other.focus();

    modal.close(true);
    expect(document.activeElement).toBe(other);
  });
});
