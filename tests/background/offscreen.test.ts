// SPDX-FileCopyrightText: 2026 Judas Desloria
// SPDX-License-Identifier: MIT

import { afterEach, describe, expect, it, vi } from 'vitest';
import { MSG_BG_ENSURE } from '../../src/bgremoval/shared';

type Listener = (
  message: unknown,
  sender: unknown,
  sendResponse: (response: unknown) => void,
) => boolean | undefined;

async function load(openContexts: unknown[]) {
  const listeners: Listener[] = [];
  const createDocument = vi.fn(async () => undefined);
  const getContexts = vi.fn(async () => openContexts);
  vi.stubGlobal('chrome', {
    action: { onClicked: { addListener: vi.fn() } },
    runtime: {
      onMessage: { addListener: (fn: Listener) => listeners.push(fn) },
      onInstalled: { addListener: vi.fn() },
      getContexts,
      ContextType: { OFFSCREEN_DOCUMENT: 'OFFSCREEN_DOCUMENT' },
    },
    offscreen: { createDocument, Reason: { WORKERS: 'WORKERS' } },
    storage: { local: { remove: vi.fn(async () => undefined) } },
  });
  await import('../../src/background/index');
  const ask = (): Promise<unknown> =>
    new Promise((resolve) => {
      for (const l of listeners) {
        if (l({ type: MSG_BG_ENSURE }, {}, resolve) === true) return;
      }
      resolve('unanswered');
    });
  return { ask, createDocument, getContexts };
}

describe('background: the page that runs the background-removal model', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it('opens the offscreen page when there is none, with a reason and a justification', async () => {
    const { ask, createDocument } = await load([]);
    expect(await ask()).toEqual({ ok: true });
    expect(createDocument).toHaveBeenCalledTimes(1);
    expect(createDocument).toHaveBeenCalledWith(
      expect.objectContaining({
        url: 'offscreen.html',
        reasons: ['WORKERS'],
        justification: expect.stringContaining('background'),
      }),
    );
  });

  it('does not open a second one when it is already open', async () => {
    const { ask, createDocument } = await load([{ contextType: 'OFFSCREEN_DOCUMENT' }]);
    expect(await ask()).toEqual({ ok: true });
    expect(createDocument).not.toHaveBeenCalled();
  });

  it('opens one page for two requests that arrive together', async () => {
    const { ask, createDocument } = await load([]);
    await Promise.all([ask(), ask()]);
    expect(createDocument).toHaveBeenCalledTimes(1);
  });

  it('answers not ok when the page cannot be opened', async () => {
    const { ask, createDocument } = await load([]);
    createDocument.mockRejectedValueOnce(new Error('nope'));
    expect(await ask()).toEqual({ ok: false });
  });
});
