// SPDX-FileCopyrightText: 2026 Judas Desloria
// SPDX-License-Identifier: MIT

// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { ndarray } from '../../src/bgremoval/ndarray';

describe('bgremoval/ndarray', () => {
  it('reads and writes by index in row-major order, like the package it stands in for', () => {
    const data = new Uint8Array(2 * 3 * 4);
    const a = ndarray(data, [2, 3, 4]);
    expect(a.shape).toEqual([2, 3, 4]);
    expect(a.stride).toEqual([12, 4, 1]);
    expect(a.size).toBe(24);
    a.set(1, 2, 3, 200);
    expect(data[1 * 12 + 2 * 4 + 3]).toBe(200);
    expect(a.get(1, 2, 3)).toBe(200);
    expect(a.get(0, 0, 0)).toBe(0);
    expect(a.data).toBe(data);
  });

  it('keeps the values it was given and works on floats', () => {
    const a = ndarray(Float32Array.from([0.5, 0.25, 1, 2]), [1, 4]);
    expect(a.get(0, 1)).toBe(0.25);
    a.set(0, 3, 4.5);
    expect(a.data[3]).toBe(4.5);
  });
});
