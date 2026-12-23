// SPDX-FileCopyrightText: 2026 Judas Desloria
// SPDX-License-Identifier: MIT

// @vitest-environment node
import { describe, it, expect, vi } from 'vitest';
import {
  chunkUrl,
  chunkUrls,
  createModelFetch,
  isModelStored,
  NeedsDownloadError,
  sha256Hex,
  type ModelStore,
} from '../../src/bgremoval/modelStore';
import type { ModelManifest } from '../../src/bgremoval/shared';

const bytes = (text: string): Blob => new Blob([text]);

async function manifestFor(pieces: string[]): Promise<ModelManifest> {
  const chunks: ModelManifest['chunks'] = [];
  let at = 0;
  for (const piece of pieces) {
    chunks.push({ hash: await sha256Hex(bytes(piece)), offsets: [at, at + piece.length] });
    at += piece.length;
  }
  return {
    key: '/models/test',
    size: at,
    mime: 'application/octet-stream',
    base: 'https://models.example/data/',
    chunks,
  };
}

function memoryStore(): ModelStore & { map: Map<string, Blob> } {
  const map = new Map<string, Blob>();
  return {
    map,
    get: async (url) => map.get(url) ?? null,
    put: async (url, blob) => void map.set(url, blob),
  };
}

describe('bgremoval/modelStore', () => {
  it('names each piece by its address under the manifest base', async () => {
    const manifest = await manifestFor(['one', 'two']);
    expect(chunkUrls(manifest)).toEqual(
      manifest.chunks.map((c) => `https://models.example/data/${c.hash}`),
    );
    expect(chunkUrl(manifest, 'abc')).toBe('https://models.example/data/abc');
  });

  it('downloads a piece once, checks it against its name, stores it and serves it from the store after', async () => {
    const manifest = await manifestFor(['hello', 'world']);
    const store = memoryStore();
    const real = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      const at = chunkUrls(manifest).indexOf(url);
      return new Response(bytes(['hello', 'world'][at] as string));
    });
    let allowed = true;
    const modelFetch = createModelFetch({
      store,
      manifest,
      fetchFn: real as unknown as typeof fetch,
      mayDownload: () => allowed,
    });

    const first = chunkUrls(manifest)[0] as string;
    expect(await (await modelFetch(first)).text()).toBe('hello');
    expect(real).toHaveBeenCalledTimes(1);
    expect(store.map.has(first)).toBe(true);

    allowed = false; // from now on the store has to be enough
    expect(await (await modelFetch(first)).text()).toBe('hello');
    expect(real).toHaveBeenCalledTimes(1);
  });

  it('refuses to download when the person has not agreed', async () => {
    const manifest = await manifestFor(['hello']);
    const real = vi.fn();
    const modelFetch = createModelFetch({
      store: memoryStore(),
      manifest,
      fetchFn: real as unknown as typeof fetch,
      mayDownload: () => false,
    });
    await expect(modelFetch(chunkUrls(manifest)[0] as string)).rejects.toBeInstanceOf(
      NeedsDownloadError,
    );
    expect(real).not.toHaveBeenCalled();
  });

  it('throws away a piece that does not match its name and does not keep it', async () => {
    const manifest = await manifestFor(['hello']);
    const store = memoryStore();
    const modelFetch = createModelFetch({
      store,
      manifest,
      fetchFn: (async () => new Response(bytes('tampered'))) as unknown as typeof fetch,
      mayDownload: () => true,
    });
    await expect(modelFetch(chunkUrls(manifest)[0] as string)).rejects.toThrow(/checksum/);
    expect(store.map.size).toBe(0);
  });

  it('reports a failed download', async () => {
    const manifest = await manifestFor(['hello']);
    const modelFetch = createModelFetch({
      store: memoryStore(),
      manifest,
      fetchFn: (async () => new Response('', { status: 503 })) as unknown as typeof fetch,
      mayDownload: () => true,
    });
    await expect(modelFetch(chunkUrls(manifest)[0] as string)).rejects.toThrow(/503/);
  });

  it('hands every other address to the real fetch untouched', async () => {
    const manifest = await manifestFor(['hello']);
    const real = vi.fn(async () => new Response('{}'));
    const modelFetch = createModelFetch({
      store: memoryStore(),
      manifest,
      fetchFn: real as unknown as typeof fetch,
      mayDownload: () => false,
    });
    await modelFetch('chrome-extension://id/bg/resources.json', { cache: 'no-store' });
    expect(real).toHaveBeenCalledWith('chrome-extension://id/bg/resources.json', {
      cache: 'no-store',
    });
  });

  it('knows the model is stored only when every piece is', async () => {
    const manifest = await manifestFor(['a', 'b', 'c']);
    const store = memoryStore();
    expect(await isModelStored(store, manifest)).toBe(false);
    const urls = chunkUrls(manifest);
    await store.put(urls[0] as string, bytes('a'));
    await store.put(urls[1] as string, bytes('b'));
    expect(await isModelStored(store, manifest)).toBe(false);
    await store.put(urls[2] as string, bytes('c'));
    expect(await isModelStored(store, manifest)).toBe(true);
  });

  it('pins the shipped model: 11 pieces that add up to its size', async () => {
    const shipped = (await import('../../src/bgremoval/model.json')).default as ModelManifest;
    expect(shipped.chunks).toHaveLength(11);
    expect(shipped.chunks.every((c) => /^[0-9a-f]{64}$/.test(c.hash))).toBe(true);
    const total = shipped.chunks.reduce((sum, c) => sum + (c.offsets[1] - c.offsets[0]), 0);
    expect(total).toBe(shipped.size);
    expect(shipped.base.startsWith('https://')).toBe(true);
  });
});
