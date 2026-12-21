/**
 * Geometry of the free crop box in the sticker editor. Everything is in the pixels of the picture as
 * it is shown on screen; the editor scales the result to the real picture when it exports.
 */

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Size {
  w: number;
  h: number;
}

export type CropHandle = 'move' | 'n' | 's' | 'e' | 'w' | 'nw' | 'ne' | 'sw' | 'se';

export const CROP_HANDLES: readonly Exclude<CropHandle, 'move'>[] = [
  'nw',
  'n',
  'ne',
  'e',
  'se',
  's',
  'sw',
  'w',
];

/** Smallest side of the crop box, so it can never collapse to nothing. */
export const MIN_CROP = 24;

export function fullRect(bounds: Size): Rect {
  return { x: 0, y: 0, w: bounds.w, h: bounds.h };
}

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

/** Moves or resizes `start` by a drag of (dx, dy) and keeps it inside `bounds`. */
export function dragRect(
  start: Rect,
  handle: CropHandle,
  dx: number,
  dy: number,
  bounds: Size,
  min: number = MIN_CROP,
): Rect {
  const minW = Math.min(min, bounds.w);
  const minH = Math.min(min, bounds.h);

  if (handle === 'move') {
    return {
      x: clamp(start.x + dx, 0, Math.max(0, bounds.w - start.w)),
      y: clamp(start.y + dy, 0, Math.max(0, bounds.h - start.h)),
      w: start.w,
      h: start.h,
    };
  }

  let left = start.x;
  let top = start.y;
  let right = start.x + start.w;
  let bottom = start.y + start.h;

  if (handle.includes('w')) left = clamp(start.x + dx, 0, right - minW);
  if (handle.includes('e')) right = clamp(right + dx, left + minW, bounds.w);
  if (handle.includes('n')) top = clamp(start.y + dy, 0, bottom - minH);
  if (handle.includes('s')) bottom = clamp(bottom + dy, top + minH, bounds.h);

  return { x: left, y: top, w: right - left, h: bottom - top };
}

/** Maps a box from screen pixels to whole picture pixels, never leaving the picture. */
export function toPictureBounds(
  rect: Rect,
  shown: Size,
  picture: Size,
): { x: number; y: number; width: number; height: number } {
  const kx = picture.w / shown.w;
  const ky = picture.h / shown.h;
  const x = clamp(Math.round(rect.x * kx), 0, picture.w - 1);
  const y = clamp(Math.round(rect.y * ky), 0, picture.h - 1);
  const width = clamp(Math.round(rect.w * kx), 1, picture.w - x);
  const height = clamp(Math.round(rect.h * ky), 1, picture.h - y);
  return { x, y, width, height };
}

/** Size the picture is drawn at so it fits the stage without being enlarged past `maxScale`. */
export function fitToStage(picture: Size, stage: Size, maxScale = 2): Size {
  if (picture.w <= 0 || picture.h <= 0) return { w: 1, h: 1 };
  const scale = Math.min(stage.w / picture.w, stage.h / picture.h, maxScale);
  return {
    w: Math.max(1, Math.round(picture.w * scale)),
    h: Math.max(1, Math.round(picture.h * scale)),
  };
}
