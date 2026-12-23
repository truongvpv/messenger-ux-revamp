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

describe('popup/PopupApp: privacy auto options', () => {
  beforeEach(() => {
    installChromeMock();
  });

  afterEach(() => {
    cleanup();
  });

  async function renderPrivacyGroup() {
    const utils = render(<PopupApp />);
    const group = await waitFor(() => utils.getByRole('group', { name: 'Privacy shield' }));
    return { ...utils, group };
  }

  it('offers Off, Auto and On in that order', async () => {
    const { group } = await renderPrivacyGroup();
    const labels = within(group)
      .getAllByRole('button')
      .map((b) => b.textContent);
    expect(labels).toEqual(['Off', 'Auto', 'On']);
  });

  it('shows the two auto options only while Auto is selected', async () => {
    const { group, queryByText, getByText } = await renderPrivacyGroup();
    expect(queryByText('Window blur')).toBeNull();
    expect(queryByText('Idle after')).toBeNull();

    fireEvent.click(within(group).getByText('Auto'));
    await waitFor(() => {
      expect(getByText('Window blur')).toBeTruthy();
      expect(getByText('Idle after')).toBeTruthy();
    });
    expect((await getSettings()).privacyMode).toBe('auto');

    fireEvent.click(within(group).getByText('On'));
    await waitFor(() => {
      expect(queryByText('Window blur')).toBeNull();
      expect(queryByText('Idle after')).toBeNull();
    });
  });

  it('starts with the defaults and saves changes to either option', async () => {
    const { group, getByLabelText } = await renderPrivacyGroup();
    fireEvent.click(within(group).getByText('Auto'));

    const windowBlur = (await waitFor(() =>
      getByLabelText('Blur when window loses focus'),
    )) as HTMLInputElement;
    const idle = getByLabelText('Idle seconds') as HTMLInputElement;
    expect(windowBlur.checked).toBe(true);
    expect(idle.value).toBe('120');

    fireEvent.click(windowBlur);
    await waitFor(async () => {
      expect((await getSettings()).privacyBlurOnFocusLoss).toBe(false);
    });

    fireEvent.input(idle, { target: { value: '45' } });
    fireEvent.change(idle, { target: { value: '45' } });
    await waitFor(async () => {
      expect((await getSettings()).privacyIdleSeconds).toBe(45);
    });
  });

  it('keeps the idle value within 0 and 3600 when typing nonsense', async () => {
    const { group, getByLabelText } = await renderPrivacyGroup();
    fireEvent.click(within(group).getByText('Auto'));
    const idle = (await waitFor(() => getByLabelText('Idle seconds'))) as HTMLInputElement;

    fireEvent.change(idle, { target: { value: '99999' } });
    await waitFor(async () => {
      expect((await getSettings()).privacyIdleSeconds).toBe(3600);
    });
    await waitFor(() => expect(idle.value).toBe('3600'));

    fireEvent.change(idle, { target: { value: '' } });
    await waitFor(async () => {
      expect((await getSettings()).privacyIdleSeconds).toBe(120);
    });
    await waitFor(() => expect(idle.value).toBe('120'));
  });
});
