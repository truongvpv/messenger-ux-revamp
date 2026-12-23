// SPDX-FileCopyrightText: 2026 Judas Desloria
// SPDX-License-Identifier: MIT

// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import {
  createMemoryStickerStore,
  createSharedStickerStore,
  STICKER_LIMIT,
  type StickerRecord,
  type StickerStore,
} from '../../src/shared/stickerStore';

const blob = (text: string): Blob => new Blob([text], { type: 'image/webp' });
const sticker = (text: string) => ({ blob: blob(text), width: 8, height: 8 });
const text = (b: Blob): Promise<string> =>
  new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.readAsText(b);
  });
const texts = async (store: StickerStore) =>
  Promise.all((await store.list()).map((r) => text(r.blob)));

/** The extension's storage: one for every site the content script runs on. */
function extensionStorage() {
  const data = new Map<string, unknown>();
  return {
    async get(keys: string | string[]) {
      return Object.fromEntries(
        [keys]
          .flat()
          .filter((k) => data.has(k))
          .map((k) => [k, structuredClone(data.get(k))]),
      );
    },
    async set(values: Record<string, unknown>) {
      for (const [k, v] of Object.entries(values)) data.set(k, structuredClone(v));
    },
    async remove(keys: string | string[]) {
      for (const k of [keys].flat()) data.delete(k);
    },
  };
}

describe('the sticker library shared by facebook.com and messenger.com', () => {
  it('shows on one site what was added or removed on the other', async () => {
    const area = extensionStorage();
    const facebook = createSharedStickerStore(area, createMemoryStickerStore(), 'facebook');
    const messenger = createSharedStickerStore(area, createMemoryStickerStore(), 'messenger');

    const first = await facebook.add(sticker('one'));
    await messenger.add(sticker('two'));
    expect(await texts(messenger)).toEqual(['two', 'one']);
    expect((await facebook.list())[0].blob.type).toBe('image/webp');

    await messenger.remove(first.id);
    expect(await texts(facebook)).toEqual(['two']);
  });

  it('brings in what each site already had, once, without bringing deleted ones back', async () => {
    const area = extensionStorage();
    const oldFacebook = createMemoryStickerStore();
    const oldMessenger = createMemoryStickerStore();
    await oldFacebook.add(sticker('from-facebook'));
    await oldFacebook.add(sticker('on-both'));
    await oldMessenger.add(sticker('on-both'));

    const facebook = createSharedStickerStore(area, oldFacebook, 'facebook');
    expect(await texts(facebook)).toEqual(['on-both', 'from-facebook']);
    const messenger = createSharedStickerStore(area, oldMessenger, 'messenger');
    expect(await texts(messenger)).toHaveLength(2);

    for (const record of await messenger.list()) await messenger.remove(record.id);
    const again = createSharedStickerStore(area, oldFacebook, 'facebook');
    expect(await again.list()).toEqual([]);
    // The site's own copy is left alone
    expect(await oldFacebook.list()).toHaveLength(2);
  });

  it('tries again later when the old library cannot be read', async () => {
    const area = extensionStorage();
    const old = createMemoryStickerStore();
    await old.add(sticker('kept'));
    let broken = true;
    const flaky: StickerStore = {
      ...old,
      list: () => (broken ? Promise.reject(new Error('blocked')) : old.list()),
    };
    const store = createSharedStickerStore(area, flaky, 'facebook');
    expect(await store.list()).toEqual([]);
    broken = false;
    expect(await texts(store)).toEqual(['kept']);
  });

  // The old library sits where the page's own scripts can write too: nothing there is taken on trust
  it('takes only sensible pictures from the old library, and no more than the limit', async () => {
    const good = (i: number): StickerRecord => ({
      id: `id-${i}`,
      blob: blob(`sticker-${i}`),
      width: 8,
      height: 8,
      createdAt: i,
    });
    const bad = [
      { ...good(1000), blob: new Blob(['x'], { type: 'text/html' }) },
      { ...good(1001), blob: new Blob([new Uint8Array(3 * 1024 * 1024)], { type: 'image/png' }) },
      { ...good(1002), blob: 'not a picture' },
      { ...good(1003), width: Number.NaN },
      { ...good(1004), createdAt: 'yesterday' },
      null,
    ] as unknown as StickerRecord[];
    const old = createMemoryStickerStore();
    const planted: StickerStore = {
      ...old,
      list: async () => [...bad, ...Array.from({ length: STICKER_LIMIT + 5 }, (_, i) => good(i))],
    };

    const store = createSharedStickerStore(extensionStorage(), planted, 'facebook');
    const records = await store.list();
    expect(records).toHaveLength(STICKER_LIMIT);
    expect(records.every((r) => r.blob.type === 'image/webp' && !r.id.startsWith('id-'))).toBe(
      true,
    );
  });

  it('is not taken down by one record it cannot read', async () => {
    const odd = new Blob(['x'], { type: 'image/x,y' });
    const svg = new Blob(['<svg/>'], { type: 'image/svg+xml' });
    const old = createMemoryStickerStore();
    for (const b of [odd, svg]) await old.add({ blob: b, width: 8, height: 8 });
    await old.add(sticker('good'));
    const area = extensionStorage();
    const store = createSharedStickerStore(area, old, 'facebook');
    expect(await texts(store)).toEqual(['good']);

    // Whatever got into the shared library another way must not hide the rest either
    await area.set({
      mui_sticker_index: [
        ...((await area.get('mui_sticker_index')).mui_sticker_index as string[]),
        'bad',
      ],
      'mui_sticker:bad': { data: 'data:image/png;base64,%%%', width: 8, height: 8, createdAt: 1 },
    });
    expect(await texts(store)).toEqual(['good']);
  });
});
