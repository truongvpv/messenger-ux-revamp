// SPDX-FileCopyrightText: 2026 Judas Desloria
// SPDX-License-Identifier: MIT

import { describe, it, expect } from 'vitest';
import {
  createIndexedDbStickerStore,
  createMemoryStickerStore,
  STICKER_LIMIT,
} from '../../src/shared/stickerStore';

const blob = (label: string): Blob => new Blob([label], { type: 'image/png' });

describe('shared/stickerStore', () => {
  it('lists the newest sticker first', async () => {
    const store = createMemoryStickerStore();
    const a = await store.add({ blob: blob('a'), width: 10, height: 10 });
    const b = await store.add({ blob: blob('b'), width: 10, height: 10 });
    const c = await store.add({ blob: blob('c'), width: 10, height: 10 });
    expect((await store.list()).map((r) => r.id)).toEqual([c.id, b.id, a.id]);
  });

  it('keeps the size and the picture it was given', async () => {
    const store = createMemoryStickerStore();
    const record = await store.add({ blob: blob('x'), width: 128, height: 96 });
    const [found] = await store.list();
    expect(found.id).toBe(record.id);
    expect(found.width).toBe(128);
    expect(found.height).toBe(96);
    expect(found.blob.type).toBe('image/png');
  });

  it('removes a sticker and ignores an unknown id', async () => {
    const store = createMemoryStickerStore();
    const a = await store.add({ blob: blob('a'), width: 1, height: 1 });
    const b = await store.add({ blob: blob('b'), width: 1, height: 1 });
    await store.remove(a.id);
    await store.remove('nope');
    expect((await store.list()).map((r) => r.id)).toEqual([b.id]);
  });

  it('refuses to grow past the limit', async () => {
    const store = createMemoryStickerStore();
    for (let i = 0; i < STICKER_LIMIT; i++) {
      await store.add({ blob: blob(String(i)), width: 1, height: 1 });
    }
    await expect(store.add({ blob: blob('one more'), width: 1, height: 1 })).rejects.toThrow(
      /limit/i,
    );
  });

  it('reports a missing IndexedDB instead of hanging', async () => {
    const store = createIndexedDbStickerStore(undefined);
    await expect(store.list()).rejects.toThrow(/not available/i);
  });
});
