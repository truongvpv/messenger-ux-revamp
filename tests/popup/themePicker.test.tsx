// SPDX-FileCopyrightText: 2026 Judas Desloria
// SPDX-License-Identifier: MIT

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, fireEvent, cleanup, waitFor, within } from '@testing-library/preact';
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
}

describe('popup/PopupApp: theme picker', () => {
  beforeEach(() => {
    installChromeMock();
  });

  afterEach(() => {
    cleanup();
  });

  async function renderThemeGroup() {
    const utils = render(<PopupApp />);
    const group = await waitFor(() => utils.getByRole('group', { name: 'Theme' }));
    return { ...utils, group };
  }

  it('lists the five themes in order, Native+ first', async () => {
    const { group } = await renderThemeGroup();
    const names = within(group)
      .getAllByRole('button')
      .map((b) => b.getAttribute('aria-label'));
    expect(names).toEqual(['Native+', 'OLED Black', 'Midnight', 'Graphite', 'Mocha']);
  });

  it('marks the current theme and shows its name', async () => {
    const { group, getByText } = await renderThemeGroup();
    expect(
      within(group).getByRole('button', { name: 'Native+' }).getAttribute('aria-pressed'),
    ).toBe('true');
    expect(getByText('Native+', { selector: '.theme-name' })).toBeTruthy();
  });

  it('saves the theme that is picked and updates the marked swatch and name', async () => {
    const { group, getByText } = await renderThemeGroup();

    fireEvent.click(within(group).getByRole('button', { name: 'Midnight' }));
    await waitFor(async () => {
      expect((await getSettings()).skin).toBe('midnight');
    });
    await waitFor(() => {
      expect(
        within(group).getByRole('button', { name: 'Midnight' }).getAttribute('aria-pressed'),
      ).toBe('true');
      expect(
        within(group).getByRole('button', { name: 'Native+' }).getAttribute('aria-pressed'),
      ).toBe('false');
      expect(getByText('Midnight', { selector: '.theme-name' })).toBeTruthy();
    });
  });
});
