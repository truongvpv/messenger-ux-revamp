// SPDX-FileCopyrightText: 2026 Judas Desloria
// SPDX-License-Identifier: MIT

// @vitest-environment node
import { describe, it, expect, vi } from 'vitest';
import { createRunner, type RemoveBackground } from '../../src/bgremoval/runner';
import { chunkUrls, sha256Hex, type ModelStore } from '../../src/bgremoval/modelStore';
import type { ModelManifest } from '../../src/bgremoval/shared';

async function setup(removeBackground: RemoveBackground, kept = false) {
  const piece = new Blob(['weights']);
  const manifest: ModelManifest = {
    key: '/models/isnet_quint8',
    size: 7,
    mime: 'application/octet-stream',
    base: 'https://models.example/',
    chunks: [{ hash: await sha256Hex(piece), offsets: [0, 7] }],
  };
  const map = new Map<string, Blob>();
  if (kept) map.set(chunkUrls(manifest)[0] as string, piece);
  const store: ModelStore = {
    get: async (url) => map.get(url) ?? null,
    put: async (url, blob) => void map.set(url, blob),
  };
  const runner = createRunner({
    store,
    manifest,
    fetchFn: fetch,
    removeBackground,
    publicPath: 'chrome-extension://id/bg/',
  });
  return { runner, manifest };
}

describe('bgremoval/runner', () => {
  it('runs the library with the pinned model and reports its progress as download or run', async () => {
    const remove = vi.fn<RemoveBackground>(async (_image, config) => {
      config.progress('fetch:/models/isnet_quint8', 22, 44);
      config.progress('fetch:/onnxruntime-web/ort-wasm-simd-threaded.wasm', 0, 0);
      config.progress('compute:inference', 1, 4);
      return new Blob(['png'], { type: 'image/png' });
    });
    const { runner } = await setup(remove, true);
    const seen: unknown[] = [];
    const out = await runner.run(new Blob(['in']), {
      download: false,
      onProgress: (p) => seen.push(p),
    });
    expect(await out.text()).toBe('png');
    expect(remove.mock.calls[0]?.[1]).toMatchObject({
      publicPath: 'chrome-extension://id/bg/',
      model: 'isnet_quint8',
      output: { format: 'image/png' },
    });
    expect(seen).toEqual([
      { phase: 'download', done: 22, total: 44 },
      { phase: 'run', done: 1, total: 4 },
    ]);
  });

  it('says the model is not ready until every piece is stored', async () => {
    const { runner } = await setup(vi.fn());
    expect(await runner.isReady()).toBe(false);
    const ready = await setup(vi.fn(), true);
    expect(await ready.runner.isReady()).toBe(true);
  });

  it('asks for the download instead of starting when the model is missing and the person has not agreed', async () => {
    const remove = vi.fn<RemoveBackground>();
    const { runner } = await setup(remove);
    await expect(
      runner.run(new Blob(['in']), { download: false, onProgress: () => undefined }),
    ).rejects.toMatchObject({ code: 'needs-download' });
    expect(remove).not.toHaveBeenCalled();
  });

  it('lets the library download only while the person has agreed', async () => {
    const seenAllowed: boolean[] = [];
    let modelFetch: typeof fetch = fetch;
    const remove: RemoveBackground = async () => {
      // what the library does: ask for a piece of the model
      const piece = chunkUrls(manifestRef)[0] as string;
      try {
        await modelFetch(piece);
        seenAllowed.push(true);
      } catch {
        seenAllowed.push(false);
      }
      return new Blob(['png']);
    };
    const { runner, manifest } = await setup(remove);
    const manifestRef = manifest;
    modelFetch = runner.modelFetch;
    // the piece is served by a stub, so no network is used
    const realFetch = vi.fn(async () => new Response(new Blob(['weights'])));
    const second = createRunner({
      store: { get: async () => null, put: async () => undefined },
      manifest,
      fetchFn: realFetch as unknown as typeof fetch,
      removeBackground: remove,
      publicPath: 'x/',
    });
    modelFetch = second.modelFetch;
    await second.run(new Blob(['in']), { download: true, onProgress: () => undefined });
    expect(seenAllowed).toEqual([true]);
    // after the run, a download is no longer allowed
    await expect(modelFetch(chunkUrls(manifest)[0] as string)).rejects.toThrow(
      /not been downloaded/,
    );
  });

  it('turns a network failure into "offline" and anything else into "failed"', async () => {
    const offline = await setup(async () => {
      throw new TypeError('Failed to fetch');
    }, true);
    await expect(
      offline.runner.run(new Blob(['in']), { download: false, onProgress: () => undefined }),
    ).rejects.toMatchObject({ code: 'offline' });

    const broken = await setup(async () => {
      throw new Error('no available backend');
    }, true);
    await expect(
      broken.runner.run(new Blob(['in']), { download: false, onProgress: () => undefined }),
    ).rejects.toMatchObject({ code: 'failed', message: 'no available backend' });
  });

  it('works on one picture at a time and carries on after a failure', async () => {
    const order: string[] = [];
    let release: () => void = () => undefined;
    let calls = 0;
    const remove: RemoveBackground = async () => {
      calls += 1;
      const mine = calls;
      order.push(`start ${mine}`);
      if (mine === 1) await new Promise<void>((resolve) => (release = resolve));
      if (mine === 2) throw new Error('boom');
      order.push(`end ${mine}`);
      return new Blob(['png']);
    };
    const { runner } = await setup(remove, true);
    const opts = { download: false, onProgress: () => undefined };
    const first = runner.run(new Blob(['1']), opts);
    const second = runner.run(new Blob(['2']), opts);
    const third = runner.run(new Blob(['3']), opts);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(order).toEqual(['start 1']);
    release();
    await first;
    await expect(second).rejects.toMatchObject({ code: 'failed' });
    await third;
    expect(order).toEqual(['start 1', 'end 1', 'start 2', 'start 3', 'end 3']);
  });
});
