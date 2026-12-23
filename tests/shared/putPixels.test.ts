// SPDX-FileCopyrightText: 2026 Judas Desloria
// SPDX-License-Identifier: MIT

import { describe, it, expect, afterEach, vi } from 'vitest';
import { putPixels } from '../../src/shared/stickerImage';

function fakeContext() {
  const target = { data: new Uint8ClampedArray(4) };
  const put = vi.fn();
  const ctx = {
    createImageData: () => target,
    putImageData: put,
  } as unknown as CanvasRenderingContext2D;
  return { ctx, target, put };
}

const pixel = { data: new Uint8ClampedArray([1, 2, 3, 4]), width: 1, height: 1 };

describe('shared/stickerImage putPixels', () => {
  afterEach(() => vi.unstubAllGlobals());

  it("copies the pixels into the canvas's own ImageData", () => {
    const { ctx, target, put } = fakeContext();
    putPixels(ctx, pixel);
    expect(Array.from(target.data)).toEqual([1, 2, 3, 4]);
    expect(put).toHaveBeenCalledWith(target, 0, 0);
  });

  it('clones them over to the page first in Firefox, which has cloneInto', () => {
    const clone = vi.fn((value: unknown) => value);
    vi.stubGlobal('cloneInto', clone);
    const { ctx } = fakeContext();
    putPixels(ctx, pixel);
    expect(clone).toHaveBeenCalledWith(pixel.data, window);
  });
});
