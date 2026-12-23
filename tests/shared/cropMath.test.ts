// SPDX-FileCopyrightText: 2026 Judas Desloria
// SPDX-License-Identifier: MIT

import { describe, it, expect } from 'vitest';
import {
  clampPanOffset,
  computeCropSourceRect,
  computeCoverScale,
} from '../../src/shared/cropMath';

describe('shared/cropMath', () => {
  it('computes cover scale so image completely fills the crop frame with no gaps', () => {
    // Landscape 1600x900 image inside 200x320 portrait frame -> must scale by height (320 / 900)
    const scale = computeCoverScale(1600, 900, 200, 320);
    expect(scale).toBeCloseTo(320 / 900, 5);
    expect(1600 * scale).toBeGreaterThanOrEqual(200);
    expect(900 * scale).toBeCloseTo(320, 5);

    // Tall 500x1500 image inside 200x320 frame -> must scale by width (200 / 500 = 0.4)
    const tallScale = computeCoverScale(500, 1500, 200, 320);
    expect(tallScale).toBeCloseTo(0.4, 5);
  });

  it('clamps pan offsets so the image never pulls inside the crop frame edges', () => {
    // 1000x1000 square in 200x320 frame -> baseScale = 0.32 -> displayed = 320x320
    // maxOffsetX = (320 - 200) / 2 = 60, maxOffsetY = (320 - 320) / 2 = 0
    const clamped = clampPanOffset({
      imgWidth: 1000,
      imgHeight: 1000,
      frameWidth: 200,
      frameHeight: 320,
      zoom: 1,
      offsetX: 500,
      offsetY: -200,
    });
    expect(clamped.offsetX).toBeCloseTo(60, 5);
    expect(clamped.offsetY).toBeCloseTo(0, 5);

    // At 2x zoom -> displayed = 640x640 -> maxX = 220, maxY = 160
    const zoomed = clampPanOffset({
      imgWidth: 1000,
      imgHeight: 1000,
      frameWidth: 200,
      frameHeight: 320,
      zoom: 2,
      offsetX: -999,
      offsetY: 999,
    });
    expect(zoomed.offsetX).toBeCloseTo(-220, 5);
    expect(zoomed.offsetY).toBeCloseTo(160, 5);
  });

  it('computes exact source crop rectangle in original image pixel coordinates', () => {
    // 1000x1000 square centered in 200x320 frame at 1x zoom:
    // baseScale = 0.32 -> displayed 320x320 -> visible frame is 200/0.32 = 625 wide x 1000 tall, centered at sx=187.5, sy=0
    const rect = computeCropSourceRect({
      imgWidth: 1000,
      imgHeight: 1000,
      frameWidth: 200,
      frameHeight: 320,
      zoom: 1,
      offsetX: 0,
      offsetY: 0,
    });
    expect(rect.sx).toBeCloseTo(187.5, 3);
    expect(rect.sy).toBeCloseTo(0, 3);
    expect(rect.sw).toBeCloseTo(625, 3);
    expect(rect.sh).toBeCloseTo(1000, 3);
  });
});
