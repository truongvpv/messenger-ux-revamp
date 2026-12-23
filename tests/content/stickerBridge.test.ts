// SPDX-FileCopyrightText: 2026 Judas Desloria
// SPDX-License-Identifier: MIT

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  ARM_LIFETIME_MS,
  armStickerSwap,
  installStickerBridge,
  PASTE_TARGET_ATTR,
  pasteThroughPage,
  STICKER_BRIDGE_TAG,
} from '../../src/content/stickerBridge';

type Win = Window & typeof globalThis;

interface FakeWindow {
  win: Win;
  realFetch: ReturnType<typeof vi.fn>;
}

/**
 * A stand-in window. jsdom leaves `event.source` empty on postMessage, which a browser never does,
 * so this one delivers messages the way a browser does: from the window itself.
 */
function makeWindow(gate: unknown = false): FakeWindow {
  const target = new EventTarget();
  const realFetch = vi.fn(async () => new Response('real'));
  const fake: Record<string, unknown> = {
    fetch: realFetch,
    location: { origin: 'https://www.facebook.com' },
    addEventListener: target.addEventListener.bind(target),
    removeEventListener: target.removeEventListener.bind(target),
    dispatchEvent: target.dispatchEvent.bind(target),
    postMessage(data: unknown) {
      setTimeout(() => {
        const event = new MessageEvent('message', { data });
        Object.defineProperty(event, 'source', { value: fake });
        target.dispatchEvent(event);
      }, 0);
    },
    require: (name: string) => (name === 'gkx' ? () => gate : undefined),
  };
  return { win: fake as unknown as Win, realFetch };
}

const picture = (): Blob => new Blob([new Uint8Array([137, 80, 78, 71])], { type: 'image/png' });
const CDN = 'https://scontent.fhan11-1.fna.fbcdn.net/v/t39.1997-6/sticker.webp';

const tick = async (ms = 5): Promise<void> => {
  await vi.advanceTimersByTimeAsync(ms);
};

/** jsdom's Blob is not the Blob that Node's Response understands, so record what it was given. */
class FakeResponse {
  constructor(
    public body: unknown,
    public init: { headers?: Record<string, string> } = {},
  ) {}
}

describe('content/stickerBridge', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('Response', FakeResponse);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  /** Installs the MAIN world half and arms it from the content script half. */
  async function armed(fake: FakeWindow, options = {}, blob: Blob = picture()) {
    installStickerBridge(fake.win);
    const pending = armStickerSwap(fake.win, blob, options);
    await tick();
    return pending;
  }

  it("answers Messenger's sticker download with our picture, once", async () => {
    const fake = makeWindow();
    const blob = picture();
    const swap = await armed(fake, {}, blob);
    expect(swap).not.toBeNull();

    const reply = (await (fake.win.fetch as typeof fetch)(CDN, {})) as unknown as FakeResponse;
    expect(reply.body).toBe(blob);
    expect(reply.init.headers?.['content-type']).toBe('image/png');
    expect(fake.realFetch).not.toHaveBeenCalled();
    await tick();
    expect(await swap!.swapped).toBe(true);

    // the next download is Messenger's own again
    await (fake.win.fetch as typeof fetch)(CDN, {});
    expect(fake.realFetch).toHaveBeenCalledTimes(1);
  });

  it('leaves every other request alone', async () => {
    const fake = makeWindow();
    const blob = picture();
    await armed(fake, {}, blob);
    const f = fake.win.fetch as typeof fetch;

    await f(CDN); // one argument
    await f(CDN, { headers: { a: 'b' } }); // options given
    await f(CDN, { method: 'POST' });
    await f('https://www.facebook.com/api/graphql/', {}); // not the CDN
    await f('https://evilfbcdn.net.example.com/x.webp', {});
    await f(new Request('https://x.fbcdn.net/a.webp'), {}); // not a string URL
    expect(fake.realFetch).toHaveBeenCalledTimes(6);

    // and the arming is still waiting for the real one
    const reply = (await f(CDN, {})) as unknown as FakeResponse;
    expect(reply.body).toBe(blob);
  });

  it('does nothing when it was never armed', async () => {
    const fake = makeWindow();
    installStickerBridge(fake.win);
    await (fake.win.fetch as typeof fetch)(CDN, {});
    expect(fake.realFetch).toHaveBeenCalledTimes(1);
  });

  it('stops waiting after a few seconds', async () => {
    const fake = makeWindow();
    await armed(fake);
    await tick(ARM_LIFETIME_MS + 100);
    await (fake.win.fetch as typeof fetch)(CDN, {});
    expect(fake.realFetch).toHaveBeenCalledTimes(1);
  });

  it('cancel takes the picture back and reports that nothing was swapped', async () => {
    const fake = makeWindow();
    const swap = await armed(fake);
    swap!.cancel();
    await tick();
    expect(await swap!.swapped).toBe(false);
    await (fake.win.fetch as typeof fetch)(CDN, {});
    expect(fake.realFetch).toHaveBeenCalledTimes(1);
  });

  it('reports false when Messenger never downloads anything', async () => {
    const fake = makeWindow();
    const swap = await armed(fake, { swapTimeoutMs: 1000 });
    await tick(1100);
    expect(await swap!.swapped).toBe(false);
  });

  it('refuses when Messenger would send only the sticker id', async () => {
    const fake = makeWindow(true); // gkx 8057 on
    expect(await armed(fake)).toBeNull();
    await (fake.win.fetch as typeof fetch)(CDN, {});
    expect(fake.realFetch).toHaveBeenCalledTimes(1);
  });

  it('refuses when the switch cannot be read', async () => {
    const fake = makeWindow();
    delete (fake.win as unknown as Record<string, unknown>).require;
    expect(await armed(fake)).toBeNull();

    const throwing = makeWindow();
    (throwing.win as unknown as Record<string, unknown>).require = () => {
      throw new Error('nope');
    };
    expect(await armed(throwing)).toBeNull();
  });

  it('gives up quietly when nothing answers', async () => {
    const fake = makeWindow(); // bridge not installed
    const pending = armStickerSwap(fake.win, picture(), { readyTimeoutMs: 200 });
    await tick(250);
    expect(await pending).toBeNull();
  });

  it('a second arming replaces the first', async () => {
    const fake = makeWindow();
    installStickerBridge(fake.win);
    void armStickerSwap(fake.win, new Blob(['aaaa'], { type: 'image/png' }));
    await tick();
    const secondBlob = new Blob(['bb'], { type: 'image/png' });
    const second = armStickerSwap(fake.win, secondBlob);
    await tick();
    const reply = (await (fake.win.fetch as typeof fetch)(CDN, {})) as unknown as FakeResponse;
    expect(reply.body).toBe(secondBlob);
    await tick();
    expect(await (await second)!.swapped).toBe(true);
  });

  it('installing twice does not wrap fetch twice', () => {
    const fake = makeWindow();
    installStickerBridge(fake.win);
    const once = fake.win.fetch;
    installStickerBridge(fake.win);
    expect(fake.win.fetch).toBe(once);
  });

  it('ignores messages that did not come from the page itself', async () => {
    const fake = makeWindow();
    installStickerBridge(fake.win);
    const replies: unknown[] = [];
    fake.win.addEventListener('message', (e) => {
      const data = (e as MessageEvent).data as { type?: string };
      if (data?.type === 'armed') replies.push(data);
    });
    const foreign = new MessageEvent('message', {
      data: { [STICKER_BRIDGE_TAG]: true, type: 'arm', id: 'x', blob: picture() },
    });
    Object.defineProperty(foreign, 'source', { value: {} });
    (fake.win as unknown as EventTarget).dispatchEvent(foreign);
    await tick();
    expect(replies).toHaveLength(0);
  });
});

/** Firefox: the page cannot read a paste made by the content script, so the page makes it. */
describe('content/stickerBridge paste', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    document.body.innerHTML = '';
  });

  function pageWindow(): Win {
    const { win } = makeWindow();
    const fake = win as unknown as Record<string, unknown>;
    fake.document = document;
    fake.Event = Event;
    fake.DataTransfer = class {
      files: File[] = [];
      items = { add: (file: File) => this.files.push(file) };
    };
    return win;
  }

  it('pastes the file into the marked composer and takes the mark off', async () => {
    document.body.innerHTML = '<div id="composer"></div>';
    const composer = document.getElementById('composer')!;
    const pasted: File[] = [];
    composer.addEventListener('paste', (event) => {
      pasted.push(...(event as ClipboardEvent).clipboardData!.files);
    });
    const win = pageWindow();
    installStickerBridge(win);

    const file = new File(['x'], 'sticker.webp', { type: 'image/webp' });
    const done = pasteThroughPage(win, composer, file);
    await tick();

    expect(await done).toBe(true);
    expect(pasted).toEqual([file]);
    expect(composer.hasAttribute(PASTE_TARGET_ATTR)).toBe(false);
  });

  it("still carries the file where the browser's ClipboardEvent ignores it, as Firefox does", async () => {
    document.body.innerHTML = '<div id="composer"></div>';
    const composer = document.getElementById('composer')!;
    const pasted: File[] = [];
    composer.addEventListener('paste', (event) => {
      pasted.push(...(event as ClipboardEvent).clipboardData!.files);
    });
    const win = pageWindow();
    (win as unknown as Record<string, unknown>).ClipboardEvent = class extends Event {
      clipboardData = { files: [] as File[] };
    };
    installStickerBridge(win);

    const file = new File(['x'], 'sticker.webp', { type: 'image/webp' });
    const done = pasteThroughPage(win, composer, file);
    await tick();

    expect(await done).toBe(true);
    expect(pasted).toEqual([file]);
  });

  it('gives up when nothing in the page answers', async () => {
    const win = pageWindow();
    const composer = document.createElement('div');
    const done = pasteThroughPage(win, composer, new File(['x'], 'a.png'), 100);
    await tick(150);
    expect(await done).toBe(false);
  });
});
