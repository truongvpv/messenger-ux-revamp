// SPDX-FileCopyrightText: 2026 Judas Desloria
// SPDX-License-Identifier: MIT

// @vitest-environment node
import { describe, it, expect, vi } from 'vitest';
import { createBackgroundRemoval, PING_MS } from '../../src/bgremoval/client';
import {
  BG_PORT_NAME,
  MSG_BG_ENSURE,
  type BgEvent,
  type BgRequest,
} from '../../src/bgremoval/shared';

type Listener<T> = (value: T) => void;

// Every browser has a FileReader; Node, which this file runs in for its Blob, does not.
vi.stubGlobal(
  'FileReader',
  class {
    result = '';
    onload: (() => void) | null = null;
    readAsDataURL(blob: Blob) {
      void blob.arrayBuffer().then((bytes) => {
        this.result = `data:;base64,${Buffer.from(bytes).toString('base64')}`;
        this.onload?.();
      });
    }
  },
);

/** A port whose far end is a function that gets each request and may answer through `emit`. */
function fakeRuntime(
  reply: (request: BgRequest, emit: (event: BgEvent) => void, close: () => void) => void,
  ensure: { ok?: boolean } | null = { ok: true },
) {
  const ports: { disconnect: ReturnType<typeof vi.fn> }[] = [];
  const runtime = {
    sendMessage: vi.fn(async () => ensure),
    connect: vi.fn(() => {
      const messageListeners: Listener<BgEvent>[] = [];
      const disconnectListeners: Listener<void>[] = [];
      const disconnect = vi.fn();
      ports.push({ disconnect });
      return {
        name: BG_PORT_NAME,
        disconnect,
        onMessage: { addListener: (l: Listener<BgEvent>) => messageListeners.push(l) },
        onDisconnect: { addListener: (l: Listener<void>) => disconnectListeners.push(l) },
        postMessage: (request: BgRequest) =>
          queueMicrotask(() =>
            reply(
              request,
              (event) => messageListeners.forEach((l) => l(event)),
              () => disconnectListeners.forEach((l) => l()),
            ),
          ),
      };
    }),
  };
  return {
    runtime: runtime as unknown as Parameters<typeof createBackgroundRemoval>[0],
    ports,
    raw: runtime,
  };
}

describe('bgremoval/client', () => {
  it('asks the background worker for the offscreen page before it connects', async () => {
    const { runtime, raw } = fakeRuntime((_r, emit) => emit({ type: 'status', cached: true }));
    expect(await createBackgroundRemoval(runtime).isReady()).toBe(true);
    expect(raw.sendMessage).toHaveBeenCalledWith({ type: MSG_BG_ENSURE });
    expect(raw.connect).toHaveBeenCalledWith({ name: BG_PORT_NAME });
  });

  it('says the model is not ready when it is not stored, or when asking fails', async () => {
    const stored = fakeRuntime((_r, emit) => emit({ type: 'status', cached: false }));
    expect(await createBackgroundRemoval(stored.runtime).isReady()).toBe(false);
    const dead = fakeRuntime(() => undefined, { ok: false });
    expect(await createBackgroundRemoval(dead.runtime).isReady()).toBe(false);
  });

  it('sends the picture as base64, reports progress and returns the PNG that comes back', async () => {
    const out = Buffer.from([137, 80, 78, 71]).toString('base64');
    let sent: BgRequest | null = null;
    const { runtime, ports } = fakeRuntime((request, emit) => {
      sent = request;
      emit({ type: 'progress', phase: 'download', done: 10, total: 44 });
      emit({ type: 'progress', phase: 'run', done: 1, total: 4 });
      emit({ type: 'done', image: out });
    });
    const progress: unknown[] = [];
    const result = await createBackgroundRemoval(runtime).remove(
      new Blob([new Uint8Array([1, 2, 3])]),
      { download: true, onProgress: (p) => progress.push(p) },
    );
    expect(sent).toEqual({
      op: 'run',
      image: Buffer.from([1, 2, 3]).toString('base64'),
      download: true,
    });
    expect(Array.from(new Uint8Array(await result.arrayBuffer()))).toEqual([137, 80, 78, 71]);
    expect(result.type).toBe('image/png');
    expect(progress).toEqual([
      { phase: 'download', done: 10, total: 44 },
      { phase: 'run', done: 1, total: 4 },
    ]);
    expect(ports[0]?.disconnect).toHaveBeenCalled();
  });

  it('turns an error event into a failure that keeps its code', async () => {
    const { runtime } = fakeRuntime((_r, emit) =>
      emit({ type: 'error', code: 'needs-download', message: 'download first' }),
    );
    await expect(
      createBackgroundRemoval(runtime).remove(new Blob(['x']), { download: false }),
    ).rejects.toMatchObject({ code: 'needs-download', message: 'download first' });
  });

  it('fails when the offscreen page goes away in the middle of the work', async () => {
    const { runtime } = fakeRuntime((_r, _emit, close) => close());
    await expect(
      createBackgroundRemoval(runtime).remove(new Blob(['x']), { download: true }),
    ).rejects.toMatchObject({ code: 'failed' });
  });

  it('fails when the background worker cannot start the page', async () => {
    const { runtime } = fakeRuntime(() => undefined, null);
    await expect(
      createBackgroundRemoval(runtime).remove(new Blob(['x']), { download: true }),
    ).rejects.toMatchObject({ code: 'failed' });
  });

  it('keeps saying it is there while it waits, so Firefox does not suspend the remover', async () => {
    vi.useFakeTimers();
    try {
      const sent: string[] = [];
      let answer: (event: BgEvent) => void = () => undefined;
      const { runtime } = fakeRuntime((request, emit) => {
        sent.push(request.op);
        answer = emit;
      });
      const ready = createBackgroundRemoval(runtime).isReady();
      await vi.advanceTimersByTimeAsync(PING_MS * 2);
      expect(sent).toEqual(['status', 'ping', 'ping']);

      answer({ type: 'status', cached: true });
      expect(await ready).toBe(true);
      await vi.advanceTimersByTimeAsync(PING_MS * 3);
      expect(sent).toHaveLength(3);
    } finally {
      vi.useRealTimers();
    }
  });
});
