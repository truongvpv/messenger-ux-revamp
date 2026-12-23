// SPDX-FileCopyrightText: 2026 Judas Desloria
// SPDX-License-Identifier: MIT

import { describe, it, expect } from 'vitest';
import {
  MAX_ZOOM,
  MIN_ZOOM,
  clampView,
  containScale,
  fullView,
  panView,
  placePicture,
  scaleOf,
  visibleBounds,
  zoomView,
} from '../../src/shared/stickerCrop';

const wide = { w: 400, h: 200 };
const FRAME = 200;

describe('shared/stickerCrop', () => {
  describe('containScale', () => {
    it('fits the longest side of the picture to the frame', () => {
      expect(containScale(wide, FRAME)).toBe(0.5);
      expect(containScale({ w: 100, h: 300 }, FRAME)).toBeCloseTo(2 / 3);
    });

    it('does not divide by nothing', () => {
      expect(containScale({ w: 0, h: 0 }, FRAME)).toBe(1);
      expect(containScale(wide, 0)).toBe(1);
    });

    it('scaleOf multiplies by the zoom', () => {
      expect(scaleOf(wide, FRAME, 2)).toBe(1);
    });
  });

  describe('the starting view', () => {
    it('shows the whole picture, centred', () => {
      const view = fullView(wide);
      expect(view).toEqual({ cx: 200, cy: 100, zoom: 1 });
      expect(visibleBounds(view, wide, FRAME)).toEqual({ x: 0, y: 0, width: 400, height: 200 });
    });

    it('draws a wide picture with empty bands above and below it', () => {
      expect(placePicture(fullView(wide), wide, FRAME)).toEqual({ x: 0, y: 50, w: 200, h: 100 });
    });
  });

  describe('clampView', () => {
    it('keeps the zoom between the limits', () => {
      expect(clampView({ cx: 200, cy: 100, zoom: 0.2 }, wide, FRAME).zoom).toBe(MIN_ZOOM);
      expect(clampView({ cx: 200, cy: 100, zoom: 99 }, wide, FRAME).zoom).toBe(MAX_ZOOM);
      expect(clampView({ cx: 200, cy: 100, zoom: NaN }, wide, FRAME).zoom).toBe(MIN_ZOOM);
    });

    it('keeps a side that is smaller than the frame centred', () => {
      // at zoom 1 the picture is 100 high in a 200 frame, so it cannot move up or down
      expect(clampView({ cx: 200, cy: 10, zoom: 1 }, wide, FRAME).cy).toBe(100);
    });

    it('stops the picture edge from sliding into the frame', () => {
      // zoom 2: the picture is 400x200 on screen, the frame shows 200 of its 400 width
      const view = clampView({ cx: -50, cy: 100, zoom: 2 }, wide, FRAME);
      expect(view.cx).toBe(100); // half the frame (100 picture pixels) from the left edge
      expect(clampView({ cx: 9999, cy: 100, zoom: 2 }, wide, FRAME).cx).toBe(300);
    });
  });

  describe('panView', () => {
    const zoomed = { cx: 200, cy: 100, zoom: 2 };

    it('dragging right shows more of the left side', () => {
      const view = panView(zoomed, 50, 0, wide, FRAME);
      expect(view.cx).toBe(150);
    });

    it('is worked out from where the drag started, not from the last move', () => {
      const a = panView(zoomed, 30, 0, wide, FRAME);
      const b = panView(zoomed, 30, 0, wide, FRAME);
      expect(a).toEqual(b);
    });

    it('stops at the picture edge however far the mouse goes', () => {
      expect(panView(zoomed, 5000, 0, wide, FRAME).cx).toBe(100);
      expect(panView(zoomed, -5000, 0, wide, FRAME).cx).toBe(300);
    });

    it('cannot move a side that already fits', () => {
      expect(panView(fullView(wide), 0, 80, wide, FRAME).cy).toBe(100);
    });
  });

  describe('zoomView', () => {
    it('zooms around the middle of the frame', () => {
      const view = zoomView({ cx: 123, cy: 100, zoom: 2 }, 3, wide, FRAME);
      expect(view).toMatchObject({ cx: 123, zoom: 3 });
    });

    it('pulls the view back inside the picture when zooming out', () => {
      const view = zoomView({ cx: 300, cy: 100, zoom: 4 }, 1, wide, FRAME);
      expect(view.cx).toBe(200);
    });
  });

  describe('visibleBounds', () => {
    it('is the part of the picture inside the frame', () => {
      const view = { cx: 100, cy: 100, zoom: 2 };
      expect(visibleBounds(view, wide, FRAME)).toEqual({ x: 0, y: 0, width: 200, height: 200 });
    });

    it('rounds outwards to whole pixels and stays inside the picture', () => {
      const bounds = visibleBounds({ cx: 133.4, cy: 100, zoom: 3 }, wide, FRAME);
      expect(bounds.x).toBeGreaterThanOrEqual(0);
      expect(bounds.x + bounds.width).toBeLessThanOrEqual(400);
      expect(bounds.width).toBeGreaterThan(0);
      expect(bounds.height).toBe(134); // 133.3 picture pixels fit the frame; the edges round outwards
    });

    it('never returns an empty box', () => {
      const bounds = visibleBounds({ cx: 0, cy: 0, zoom: 4 }, { w: 1, h: 1 }, FRAME);
      expect(bounds).toEqual({ x: 0, y: 0, width: 1, height: 1 });
    });
  });
});
