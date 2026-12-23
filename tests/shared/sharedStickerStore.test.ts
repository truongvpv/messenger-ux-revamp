// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import {
  createMemoryStickerStore,
  createSharedStickerStore,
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
});
