import { describe, it, expect } from 'vitest';
import {
  dragRect,
  fitToStage,
  fullRect,
  MIN_CROP,
  toPictureBounds,
  type Rect,
} from '../../src/shared/stickerCrop';

const bounds = { w: 200, h: 100 };
const start: Rect = { x: 50, y: 20, w: 100, h: 60 };

describe('shared/stickerCrop', () => {
  describe('dragRect: move', () => {
    it('shifts the box without changing its size', () => {
      expect(dragRect(start, 'move', 10, -5, bounds)).toEqual({ x: 60, y: 15, w: 100, h: 60 });
    });

    it('stops at every edge of the picture', () => {
      expect(dragRect(start, 'move', -500, -500, bounds)).toMatchObject({ x: 0, y: 0 });
      expect(dragRect(start, 'move', 500, 500, bounds)).toMatchObject({ x: 100, y: 40 });
    });
  });

  describe('dragRect: resize', () => {
    it('moves only the edges the handle touches', () => {
      expect(dragRect(start, 'e', 20, 99, bounds)).toEqual({ x: 50, y: 20, w: 120, h: 60 });
      expect(dragRect(start, 'n', 99, -10, bounds)).toEqual({ x: 50, y: 10, w: 100, h: 70 });
      expect(dragRect(start, 'sw', -20, 10, bounds)).toEqual({ x: 30, y: 20, w: 120, h: 70 });
    });

    it('cannot leave the picture', () => {
      expect(dragRect(start, 'se', 999, 999, bounds)).toEqual({ x: 50, y: 20, w: 150, h: 80 });
      expect(dragRect(start, 'nw', -999, -999, bounds)).toEqual({ x: 0, y: 0, w: 150, h: 80 });
    });

    it('cannot shrink below the minimum, from either side', () => {
      const fromRight = dragRect(start, 'w', 999, 0, bounds);
      expect(fromRight.w).toBe(MIN_CROP);
      expect(fromRight.x + fromRight.w).toBe(150);
      const fromBottom = dragRect(start, 'n', 0, 999, bounds);
      expect(fromBottom.h).toBe(MIN_CROP);
      expect(fromBottom.y + fromBottom.h).toBe(80);
    });

    it('lets a picture smaller than the minimum be cropped at its own size', () => {
      expect(dragRect({ x: 0, y: 0, w: 10, h: 10 }, 'e', -5, 0, { w: 10, h: 10 })).toMatchObject({
        w: 10,
      });
    });
  });

  describe('toPictureBounds', () => {
    it('scales a box from the screen to the picture', () => {
      const out = toPictureBounds(
        { x: 10, y: 5, w: 50, h: 25 },
        { w: 100, h: 50 },
        { w: 400, h: 200 },
      );
      expect(out).toEqual({ x: 40, y: 20, width: 200, height: 100 });
    });

    it('rounds to whole pixels and stays inside the picture', () => {
      const out = toPictureBounds(fullRect({ w: 77, h: 33 }), { w: 77, h: 33 }, { w: 512, h: 220 });
      expect(out).toEqual({ x: 0, y: 0, width: 512, height: 220 });
      const edge = toPictureBounds(
        { x: 76.9, y: 32.9, w: 5, h: 5 },
        { w: 77, h: 33 },
        { w: 512, h: 220 },
      );
      expect(edge.x + edge.width).toBeLessThanOrEqual(512);
      expect(edge.y + edge.height).toBeLessThanOrEqual(220);
      expect(edge.width).toBeGreaterThanOrEqual(1);
    });
  });

  describe('fitToStage', () => {
    it('shrinks a large picture to the stage', () => {
      expect(fitToStage({ w: 512, h: 256 }, { w: 230, h: 210 })).toEqual({ w: 230, h: 115 });
      expect(fitToStage({ w: 256, h: 512 }, { w: 230, h: 210 })).toEqual({ w: 105, h: 210 });
    });

    it('enlarges a small picture, but not past the limit', () => {
      expect(fitToStage({ w: 40, h: 40 }, { w: 230, h: 210 })).toEqual({ w: 80, h: 80 });
    });

    it('survives an empty picture', () => {
      expect(fitToStage({ w: 0, h: 0 }, { w: 230, h: 210 })).toEqual({ w: 1, h: 1 });
    });
  });
});
