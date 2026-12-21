import { describe, it, expect } from 'vitest';
import {
  addOutline,
  contentBounds,
  createPixelImage,
  cropWithPadding,
  fitWithin,
  hasTransparency,
  makeStickerPixels,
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
      expect(makeStickerPixels(createPixelImage(8, 8))).toBeNull();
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

  describe('makeStickerPixels', () => {
    it('cuts the background, trims and outlines in one go', () => {
      const img = solid(60, 40, WHITE);
      fillRect(img, 20, 10, 20, 20, RED);
      const result = makeStickerPixels(img);
      expect(result).not.toBeNull();
      expect(result?.backgroundRemoved).toBe(true);
      const radius = outlineRadiusFor(20);
      // 20px subject + outline on each side + 1px safety margin on each side
      expect(result?.image.width).toBe(20 + (radius + 1) * 2);
      expect(result?.image.height).toBe(20 + (radius + 1) * 2);
      expect(pixel(result!.image, 0, 0)[3]).toBe(0);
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
