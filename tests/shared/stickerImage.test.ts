// SPDX-FileCopyrightText: 2026 Judas Desloria
// SPDX-License-Identifier: MIT

import { describe, it, expect } from 'vitest';
import {
  addOutline,
  contentBounds,
  createPixelImage,
  cropWithPadding,
  fitWithin,
  hasTransparency,
  cropPixels,
  prepareLayers,
  renderSticker,
  rotateQuarter,
  outlineRadiusFor,
  removePlainBackground,
  type PixelImage,
} from '../../src/shared/stickerImage';

type Rgba = [number, number, number, number];

function solid(width: number, height: number, colour: Rgba): PixelImage {
  const img = createPixelImage(width, height);
  for (let p = 0; p < width * height; p++) img.data.set(colour, p * 4);
  return img;
}

function fillRect(img: PixelImage, x: number, y: number, w: number, h: number, colour: Rgba): void {
  for (let yy = y; yy < y + h; yy++) {
    for (let xx = x; xx < x + w; xx++) img.data.set(colour, (yy * img.width + xx) * 4);
  }
}

function pixel(img: PixelImage, x: number, y: number): Rgba {
  const i = (y * img.width + x) * 4;
  return [img.data[i], img.data[i + 1], img.data[i + 2], img.data[i + 3]];
}

const WHITE: Rgba = [255, 255, 255, 255];
const RED: Rgba = [220, 30, 30, 255];

describe('shared/stickerImage', () => {
  describe('removePlainBackground', () => {
    it('clears a plain background and keeps the subject', () => {
      const img = solid(30, 30, WHITE);
      fillRect(img, 10, 10, 10, 10, RED);
      expect(removePlainBackground(img)).toBe(true);
      expect(pixel(img, 0, 0)[3]).toBe(0);
      expect(pixel(img, 29, 29)[3]).toBe(0);
      expect(pixel(img, 15, 15)).toEqual(RED);
    });

    it('keeps a patch of background colour that sits inside the subject', () => {
      const img = solid(40, 40, WHITE);
      fillRect(img, 8, 8, 24, 24, RED);
      fillRect(img, 18, 18, 4, 4, WHITE); // an eye: the same white, but fenced in by the subject
      expect(removePlainBackground(img)).toBe(true);
      expect(pixel(img, 19, 19)).toEqual(WHITE);
    });

    it('does nothing when the picture is already see-through', () => {
      const img = solid(20, 20, [0, 0, 0, 0]);
      fillRect(img, 5, 5, 10, 10, RED);
      expect(hasTransparency(img)).toBe(true);
      expect(removePlainBackground(img)).toBe(false);
      expect(pixel(img, 15, 15)[3]).toBe(0);
    });

    it('does nothing when the corners are different colours', () => {
      const img = solid(20, 20, WHITE);
      fillRect(img, 0, 0, 3, 3, [0, 0, 0, 255]);
      expect(removePlainBackground(img)).toBe(false);
      expect(pixel(img, 19, 19)[3]).toBe(255);
    });

    it('does nothing for a picture that is one flat colour', () => {
      const img = solid(20, 20, WHITE);
      expect(removePlainBackground(img)).toBe(false);
      expect(pixel(img, 10, 10)[3]).toBe(255);
    });
  });

  describe('bounds and padding', () => {
    it('finds the visible box and crops it with a margin', () => {
      const img = createPixelImage(20, 20);
      fillRect(img, 6, 4, 5, 3, RED);
      expect(contentBounds(img)).toEqual({ x: 6, y: 4, width: 5, height: 3 });

      const cropped = cropWithPadding(img, { x: 6, y: 4, width: 5, height: 3 }, 2);
      expect(cropped.width).toBe(9);
      expect(cropped.height).toBe(7);
      expect(pixel(cropped, 2, 2)).toEqual(RED);
      expect(pixel(cropped, 0, 0)[3]).toBe(0);
    });

    it('reports an empty picture as null', () => {
      expect(contentBounds(createPixelImage(8, 8))).toBeNull();
      expect(
        renderSticker(
          prepareLayers(createPixelImage(8, 8)),
          { x: 0, y: 0, width: 8, height: 8 },
          'outlined',
        ),
      ).toBeNull();
    });
  });

  describe('addOutline', () => {
    it('draws a white ring around the subject without touching its colours', () => {
      const radius = 3;
      const img = createPixelImage(20, 20);
      fillRect(img, 7, 7, 6, 6, RED);
      const out = addOutline(img, radius);

      expect(pixel(out, 10, 10)).toEqual(RED);
      expect(pixel(out, 5, 10)).toEqual([255, 255, 255, 255]); // 2px left of the subject
      expect(pixel(out, 10, 4)).toEqual([255, 255, 255, 255]); // 3px above
      expect(pixel(out, 10, 2)[3]).toBe(0); // beyond the ring
      expect(pixel(out, 0, 0)[3]).toBe(0);
    });

    it('rounds the outline at corners instead of squaring it off', () => {
      const img = createPixelImage(24, 24);
      fillRect(img, 9, 9, 6, 6, RED);
      const out = addOutline(img, 4);
      expect(pixel(out, 9 - 4, 9 - 4)[3]).toBe(0); // the square corner would be here
      expect(pixel(out, 9 - 1, 9 - 1)[3]).toBe(255);
    });

    it('keeps a soft edge soft: half-visible pixels stay blended', () => {
      const img = createPixelImage(12, 12);
      fillRect(img, 4, 4, 4, 4, [200, 0, 0, 128]);
      const out = addOutline(img, 2);
      const edge = pixel(out, 5, 5);
      expect(edge[3]).toBe(255);
      expect(edge[0]).toBeGreaterThan(200); // red blended toward the white outline underneath
    });
  });

  describe('rotateQuarter', () => {
    /** A 3x2 picture whose pixels carry their own index in the red channel. */
    const numbered = (): PixelImage => {
      const img = createPixelImage(3, 2);
      for (let p = 0; p < 6; p++) img.data.set([p * 10, 0, 0, 255], p * 4);
      return img;
    };
    const reds = (img: PixelImage): number[] => {
      const out: number[] = [];
      for (let p = 0; p < img.width * img.height; p++) out.push(img.data[p * 4] / 10);
      return out;
    };

    it('turns clockwise and swaps the sides', () => {
      const out = rotateQuarter(numbered(), 1);
      expect([out.width, out.height]).toEqual([2, 3]);
      // [0 1 2]        [3 0]
      // [3 4 5]  -->   [4 1]
      //                [5 2]
      expect(reds(out)).toEqual([3, 0, 4, 1, 5, 2]);
    });

    it('turns anticlockwise with a negative count', () => {
      const out = rotateQuarter(numbered(), -1);
      expect([out.width, out.height]).toEqual([2, 3]);
      expect(reds(out)).toEqual([2, 5, 1, 4, 0, 3]);
    });

    it('half a turn reverses the picture and four turns return it', () => {
      expect(reds(rotateQuarter(numbered(), 2))).toEqual([5, 4, 3, 2, 1, 0]);
      expect(reds(rotateQuarter(numbered(), 4))).toEqual([0, 1, 2, 3, 4, 5]);
    });

    it('leaves the original untouched', () => {
      const img = numbered();
      rotateQuarter(img, 1);
      expect(reds(img)).toEqual([0, 1, 2, 3, 4, 5]);
    });
  });

  describe('cropPixels', () => {
    it('copies only the box', () => {
      const img = solid(10, 10, WHITE);
      fillRect(img, 2, 3, 4, 2, RED);
      const out = cropPixels(img, { x: 2, y: 3, width: 4, height: 2 });
      expect([out.width, out.height]).toEqual([4, 2]);
      expect(pixel(out, 0, 0)).toEqual(RED);
      expect(pixel(out, 3, 1)).toEqual(RED);
    });

    it('keeps a box that sticks out inside the picture', () => {
      const out = cropPixels(solid(10, 10, WHITE), { x: 8, y: 8, width: 50, height: 50 });
      expect([out.width, out.height]).toEqual([2, 2]);
    });
  });

  describe('renderSticker', () => {
    /** A 60x40 white photo with a 20x20 red subject. */
    const photo = (): PixelImage => {
      const img = solid(60, 40, WHITE);
      fillRect(img, 20, 10, 20, 20, RED);
      return img;
    };
    const everything = { x: 0, y: 0, width: 60, height: 40 };

    it('original keeps the whole crop with its background', () => {
      const out = renderSticker(prepareLayers(photo()), everything, 'original')!;
      expect([out.width, out.height]).toEqual([60, 40]);
      expect(pixel(out, 0, 0)).toEqual(WHITE);
    });

    it('original respects the crop box', () => {
      const out = renderSticker(
        prepareLayers(photo()),
        { x: 20, y: 10, width: 20, height: 20 },
        'original',
      )!;
      expect([out.width, out.height]).toEqual([20, 20]);
      expect(pixel(out, 10, 10)).toEqual(RED);
    });

    it('no outline cuts the background and trims to the subject', () => {
      const layers = prepareLayers(photo());
      expect(layers.cutoutWorked).toBe(true);
      const out = renderSticker(layers, everything, 'cutout')!;
      expect([out.width, out.height]).toEqual([20, 20]);
      expect(pixel(out, 10, 10)).toEqual(RED);
      expect(pixel(out, 0, 0)[3]).toBeGreaterThan(0); // the softened rim of the cut edge stays
    });

    it('outlined adds a white ring around the trimmed subject', () => {
      const out = renderSticker(prepareLayers(photo()), everything, 'outlined')!;
      const radius = outlineRadiusFor(20);
      expect([out.width, out.height]).toEqual([20 + (radius + 1) * 2, 20 + (radius + 1) * 2]);
      expect(pixel(out, 0, 0)[3]).toBe(0);
      expect(pixel(out, radius, Math.floor(out.height / 2))).toEqual([255, 255, 255, 255]);
      expect(pixel(out, Math.floor(out.width / 2), Math.floor(out.height / 2))).toEqual(RED);
    });

    it('outlined and no outline are the same size of subject, so the outline is the only difference', () => {
      const layers = prepareLayers(photo());
      const plain = renderSticker(layers, everything, 'cutout')!;
      const ringed = renderSticker(layers, everything, 'outlined')!;
      expect(ringed.width).toBeGreaterThan(plain.width);
    });

    it('a crop that holds only background leaves nothing to cut out', () => {
      const layers = prepareLayers(photo());
      expect(renderSticker(layers, { x: 0, y: 0, width: 10, height: 10 }, 'cutout')).toBeNull();
      expect(
        renderSticker(layers, { x: 0, y: 0, width: 10, height: 10 }, 'original'),
      ).not.toBeNull();
    });

    it('with no plain background the cut-out styles keep the whole crop', () => {
      const noisy = createPixelImage(40, 40);
      for (let p = 0; p < 1600; p++)
        noisy.data.set([(p * 37) % 256, (p * 91) % 256, (p * 13) % 256, 255], p * 4);
      const layers = prepareLayers(noisy);
      expect(layers.cutoutWorked).toBe(false);
      const out = renderSticker(layers, { x: 0, y: 0, width: 40, height: 40 }, 'cutout')!;
      expect([out.width, out.height]).toEqual([40, 40]);
    });

    it('does not change the picture it was given', () => {
      const img = photo();
      prepareLayers(img);
      expect(pixel(img, 0, 0)).toEqual(WHITE);
    });
  });

  describe('fitWithin', () => {
    it('shrinks the longest side and keeps the ratio', () => {
      expect(fitWithin(800, 400, 400)).toEqual([400, 200]);
      expect(fitWithin(300, 900, 450)).toEqual([150, 450]);
    });

    it('never enlarges', () => {
      expect(fitWithin(100, 50, 400)).toEqual([100, 50]);
    });
  });
});
