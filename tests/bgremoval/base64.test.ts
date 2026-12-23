// SPDX-FileCopyrightText: 2026 Judas Desloria
// SPDX-License-Identifier: MIT

import { describe, it, expect } from 'vitest';
import { blobToBase64, fromBase64 } from '../../src/bgremoval/base64';

const bytes = Uint8Array.from({ length: 100_000 }, (_, i) => i % 256);

describe('bgremoval/base64', () => {
  it('turns a picture into base64 and back', async () => {
    const back = fromBase64(await blobToBase64(new Blob([bytes])), 'image/png');
    expect(back.type).toBe('image/png');
    expect(back.size).toBe(bytes.length);
    expect(await blobToBase64(back)).toBe(Buffer.from(bytes).toString('base64'));
  });

  it("never opens the blob's bytes as an array, which Firefox refuses a content script", async () => {
    const blob = new Blob([bytes]);
    blob.arrayBuffer = () =>
      Promise.reject(new Error('Permission denied to access property "constructor"'));
    expect(await blobToBase64(blob)).toBe(Buffer.from(bytes).toString('base64'));
  });
});
