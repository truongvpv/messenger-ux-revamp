// SPDX-FileCopyrightText: 2026 Judas Desloria
// SPDX-License-Identifier: MIT

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, fireEvent, cleanup, waitFor } from '@testing-library/preact';
import { PopupApp } from '../../src/popup/PopupApp';
import { getSettings } from '../../src/shared/settings';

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
    tabs: { create: vi.fn() },
  });
  return store;
}

function setReducedMotion(reduce: boolean) {
  vi.stubGlobal(
    'matchMedia',
    vi.fn((query: string) => ({
      matches: reduce && query === '(prefers-reduced-motion: reduce)',
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  );
}

const MOTION_SWITCHES = [
  { label: 'Hover motion', key: 'chatRowHover' },
  { label: 'Tactile press', key: 'chatRowPress' },
  { label: 'More animation', key: 'moreAnimation' },
] as const;

describe('popup/PopupApp: motion switches and the reduced-motion confirmation', () => {
  let store: Record<string, unknown>;

  beforeEach(() => {
    store = installChromeMock();
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  async function renderLoaded() {
    const utils = render(<PopupApp />);
    const checkbox = (label: string): HTMLInputElement =>
      utils.getByText(label).closest('label')!.querySelector('input')!;
    await waitFor(() => expect(checkbox('Hover motion').disabled).toBe(false));
    return { ...utils, checkbox };
  }

  it('shows a More animation switch in Sidebars & Motion', async () => {
    setReducedMotion(false);
    const { checkbox, getByText } = await renderLoaded();
    expect(getByText('Sidebars & Motion')).toBeTruthy();
    expect(checkbox('More animation').checked).toBe(true);
  });

  it('starts hover motion, tactile press and more animation switched off under reduced motion', async () => {
    setReducedMotion(true);
    const { checkbox } = await renderLoaded();
    for (const { label } of MOTION_SWITCHES) {
      expect(checkbox(label).checked, label).toBe(false);
    }
  });

  it('greys out Right sidebar slide while More animation is off', async () => {
    setReducedMotion(true);
    const { checkbox } = await renderLoaded();
    expect(checkbox('Right sidebar slide').disabled).toBe(true);
  });

  for (const { label, key } of MOTION_SWITCHES) {
    it(`asks before turning on ${label} under reduced motion, and "Keep it off" leaves it off`, async () => {
      setReducedMotion(true);
      const { checkbox, getByRole, getByText, queryByRole } = await renderLoaded();

      fireEvent.click(checkbox(label));

      const dialog = await waitFor(() => getByRole('alertdialog'));
      expect(dialog.textContent).toContain(`Turn on ${label}?`);
      // Nothing saved while the question is open, and the switch has not moved
      expect(store['mui_plus_settings']).toBeUndefined();
      expect(checkbox(label).checked).toBe(false);

      fireEvent.click(getByText('Keep it off'));
      await waitFor(() => expect(queryByRole('alertdialog')).toBeNull());
      expect(checkbox(label).checked).toBe(false);
      expect(store['mui_plus_settings']).toBeUndefined();
    });

    it(`turns on ${label} only after "Turn on" is pressed`, async () => {
      setReducedMotion(true);
      const { checkbox, getByRole, getByText, queryByRole } = await renderLoaded();

      fireEvent.click(checkbox(label));
      await waitFor(() => getByRole('alertdialog'));
      expect((await getSettings())[key]).toBe(false);

      fireEvent.click(getByText('Turn on'));
      await waitFor(() => expect(queryByRole('alertdialog')).toBeNull());
      await waitFor(() => expect(checkbox(label).checked).toBe(true));
      expect((await getSettings())[key]).toBe(true);
    });
  }

  it('focuses "Keep it off" first and keeps Tab inside the dialog', async () => {
    setReducedMotion(true);
    const { checkbox, getByRole, getByText } = await renderLoaded();
    fireEvent.click(checkbox('Hover motion'));
    await waitFor(() => getByRole('alertdialog'));

    const keep = getByText('Keep it off');
    const turnOn = getByText('Turn on');
    expect(document.activeElement).toBe(keep);

    fireEvent.keyDown(window, { key: 'Tab' });
    expect(document.activeElement).toBe(turnOn);
    fireEvent.keyDown(window, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(keep);
  });

  it('cancels on Escape without letting the key reach a handler behind the dialog', async () => {
    setReducedMotion(true);
    const behind = vi.fn();
    document.addEventListener('keydown', behind, true);
    try {
      const { checkbox, getByRole, queryByRole } = await renderLoaded();
      fireEvent.click(checkbox('Tactile press'));
      await waitFor(() => getByRole('alertdialog'));

      fireEvent.keyDown(window, { key: 'Escape' });
      await waitFor(() => expect(queryByRole('alertdialog')).toBeNull());
      expect(behind).not.toHaveBeenCalled();
      expect(checkbox('Tactile press').checked).toBe(false);
      expect((await getSettings()).chatRowPress).toBe(false);
    } finally {
      document.removeEventListener('keydown', behind, true);
    }
  });

  it('never asks when the system does not reduce motion, and turning a switch off never asks', async () => {
    setReducedMotion(false);
    const { checkbox, queryByRole } = await renderLoaded();

    fireEvent.click(checkbox('More animation'));
    await waitFor(() => expect(checkbox('More animation').checked).toBe(false));
    expect(queryByRole('alertdialog')).toBeNull();
    expect((await getSettings()).moreAnimation).toBe(false);

    fireEvent.click(checkbox('More animation'));
    await waitFor(() => expect(checkbox('More animation').checked).toBe(true));
    expect(queryByRole('alertdialog')).toBeNull();
    expect((await getSettings()).moreAnimation).toBe(true);
  });

  it('turns Right sidebar slide back on only after More animation is confirmed on', async () => {
    setReducedMotion(true);
    const { checkbox, getByRole, getByText, queryByRole } = await renderLoaded();
    expect(checkbox('Right sidebar slide').disabled).toBe(true);

    fireEvent.click(checkbox('More animation'));
    await waitFor(() => getByRole('alertdialog'));
    fireEvent.click(getByText('Turn on'));
    await waitFor(() => expect(queryByRole('alertdialog')).toBeNull());

    await waitFor(() => expect(checkbox('Right sidebar slide').disabled).toBe(false));
  });
});
