import {
  CROP_HANDLES,
  dragRect,
  fitToStage,
  fullRect,
  toPictureBounds,
  type CropHandle,
  type Rect,
  type Size,
} from '../shared/stickerCrop';
import {
  decodeToPixels,
  encodePng,
  prepareLayers,
  renderSticker,
  rotateQuarter,
  type EncodedSticker,
  type PixelImage,
  type StickerLayers,
  type StickerMode,
} from '../shared/stickerImage';
import {
  cutoutIconSvg,
  originalIconSvg,
  outlinedIconSvg,
  rotateLeftIconSvg,
  rotateRightIconSvg,
} from './stickerIcon';

/**
 * The editor that opens after a picture is picked: crop box, rotate, and three looks (original, no
 * outline, outlined). Its text is English whatever language Messenger is in.
 */

export interface StickerEditorDeps {
  decode: (file: File) => Promise<PixelImage>;
  encode: (image: PixelImage) => Promise<EncodedSticker>;
  /** Draws the picture onto the stage canvas. Tests replace it because jsdom has no canvas. */
  paint: (canvas: HTMLCanvasElement, image: PixelImage) => void;
}

export function createDefaultEditorDeps(doc: Document): StickerEditorDeps {
  return {
    decode: (file) => decodeToPixels(file, doc),
    encode: (image) => encodePng(image, doc),
    paint: (canvas, image) => {
      canvas.width = image.width;
      canvas.height = image.height;
      const ctx = canvas.getContext('2d');
      ctx?.putImageData(
        new ImageData(new Uint8ClampedArray(image.data), image.width, image.height),
        0,
        0,
      );
    },
  };
}

export interface StickerEditorOptions {
  file: File;
  /** Shown as "1 of 3" when several pictures were picked at once. */
  position?: { index: number; total: number };
  onDone: (sticker: EncodedSticker) => void;
  onCancel: () => void;
  onError: (error: unknown) => void;
  /** Width the stage may use. */
  availableWidth?: () => number;
}

export interface StickerEditor {
  element: HTMLElement;
  /** Updates the "1 of 3" in the title when more pictures join the queue. */
  setPosition: (position: { index: number; total: number }) => void;
  destroy: () => void;
}

export const MODE_LABELS: Record<StickerMode, string> = {
  original: 'Original',
  cutout: 'No outline',
  outlined: 'Outlined',
};

const MODE_ICONS: Record<StickerMode, () => string> = {
  original: () => originalIconSvg(28),
  cutout: () => cutoutIconSvg(28),
  outlined: () => outlinedIconSvg(28),
};

const STAGE_MAX_HEIGHT = 210;
const STAGE_DEFAULT_WIDTH = 230;
const NUDGE = 4;

export const STICKER_EDITOR_STYLES = `
.mui-se { display: flex; flex-direction: column; gap: 10px; }
.mui-se-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; min-height: 32px; }
.mui-se-title { flex: 1; text-align: center; font: 600 15px/1.2 system-ui, sans-serif; color: var(--primary-text, inherit); }
.mui-se-text {
  border: 0;
  border-radius: 8px;
  padding: 7px 10px;
  background: transparent;
  color: var(--secondary-text, #b0b3b8);
  font: 600 14px/1 system-ui, sans-serif;
  cursor: pointer;
}
.mui-se-text:hover:not(:disabled) { background: var(--hover-overlay, rgba(128, 128, 128, 0.2)); }
.mui-se-text:disabled { opacity: 0.5; cursor: default; }
.mui-se-primary { color: var(--accent, #0866ff); }
.mui-se-stagewrap { display: flex; justify-content: center; padding: 12px 12px 4px; }
.mui-se-stage { position: relative; touch-action: none; user-select: none; }
.mui-se-clip {
  position: absolute;
  inset: 0;
  overflow: hidden;
  border-radius: 8px;
  background: repeating-conic-gradient(#8c8c8c 0% 25%, #b4b4b4 0% 50%) 50% / 16px 16px;
}
.mui-se-canvas { display: block; width: 100%; height: 100%; }
.mui-se-shade { position: absolute; background: rgba(0, 0, 0, 0.55); pointer-events: none; }
.mui-se-crop {
  position: absolute;
  box-sizing: border-box;
  border: 2px solid #fff;
  border-radius: 8px;
  cursor: move;
  outline: none;
  touch-action: none;
}
.mui-se-crop:focus-visible { outline: 2px solid var(--accent, #0866ff); outline-offset: 2px; }
.mui-se-handle { position: absolute; width: 24px; height: 24px; touch-action: none; }
.mui-se-handle::after {
  content: "";
  position: absolute;
  left: 7px;
  top: 7px;
  width: 10px;
  height: 10px;
  border-radius: 50%;
  background: #fff;
  box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.45);
}
.mui-se-handle[data-handle="nw"] { left: -13px; top: -13px; cursor: nwse-resize; }
.mui-se-handle[data-handle="n"] { left: calc(50% - 12px); top: -13px; cursor: ns-resize; }
.mui-se-handle[data-handle="ne"] { right: -13px; top: -13px; cursor: nesw-resize; }
.mui-se-handle[data-handle="e"] { right: -13px; top: calc(50% - 12px); cursor: ew-resize; }
.mui-se-handle[data-handle="se"] { right: -13px; bottom: -13px; cursor: nwse-resize; }
.mui-se-handle[data-handle="s"] { left: calc(50% - 12px); bottom: -13px; cursor: ns-resize; }
.mui-se-handle[data-handle="sw"] { left: -13px; bottom: -13px; cursor: nesw-resize; }
.mui-se-handle[data-handle="w"] { left: -13px; top: calc(50% - 12px); cursor: ew-resize; }
.mui-se-loading { display: flex; align-items: center; justify-content: center; min-height: 120px; font-size: 13px; color: var(--secondary-text, #8a8d91); }
.mui-se-tools { display: flex; justify-content: center; gap: 8px; }
.mui-se-tool {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  border: 0;
  border-radius: 10px;
  background: var(--secondary-button-background, rgba(128, 128, 128, 0.22));
  color: var(--primary-icon, #e4e6eb);
  cursor: pointer;
}
.mui-se-tool:hover:not(:disabled) { background: var(--hover-overlay, rgba(128, 128, 128, 0.34)); }
.mui-se-tool:disabled { opacity: 0.5; cursor: default; }
.mui-se-hint { min-height: 16px; margin: 0; text-align: center; font-size: 12px; line-height: 1.3; color: var(--secondary-text, #8a8d91); }
.mui-se-modes { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
.mui-se-mode {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 6px;
  box-sizing: border-box;
  aspect-ratio: 1 / 1;
  min-width: 0;
  padding: 6px;
  border: 2px solid transparent;
  border-radius: 12px;
  background: var(--secondary-button-background, rgba(128, 128, 128, 0.22));
  color: var(--secondary-text, #b0b3b8);
  font: 600 12px/1.15 system-ui, sans-serif;
  text-align: center;
  cursor: pointer;
  transition: background-color 0.12s ease, border-color 0.12s ease, color 0.12s ease;
}
.mui-se-mode:hover:not(:disabled) { background: var(--hover-overlay, rgba(128, 128, 128, 0.34)); }
.mui-se-mode[aria-checked="true"] { border-color: var(--accent, #0866ff); color: var(--primary-text, #e4e6eb); }
.mui-se-mode:disabled { opacity: 0.5; cursor: default; }
.mui-se-mode:focus-visible,
.mui-se-tool:focus-visible,
.mui-se-text:focus-visible { outline: 2px solid var(--accent, #0866ff); outline-offset: 2px; }
html[data-mui-more-anim="off"] .mui-se-mode { transition: none !important; }
`;

export function createStickerEditor(
  doc: Document,
  options: StickerEditorOptions,
  deps: StickerEditorDeps = createDefaultEditorDeps(doc),
): StickerEditor {
  let base: PixelImage | null = null;
  let turns = 0;
  let mode: StickerMode = 'outlined';
  const layersCache = new Map<number, StickerLayers>();
  let shown: Size = { w: 1, h: 1 };
  let crop: Rect = fullRect(shown);
  let busy = false;
  let destroyed = false;
  let drag: { handle: CropHandle; startX: number; startY: number; start: Rect } | null = null;

  const el = <K extends keyof HTMLElementTagNameMap>(
    tag: K,
    className?: string,
  ): HTMLElementTagNameMap[K] => {
    const node = doc.createElement(tag);
    if (className) node.className = className;
    return node;
  };

  const iconButton = (label: string, html: string): HTMLButtonElement => {
    const b = el('button', 'mui-se-tool');
    b.type = 'button';
    b.setAttribute('aria-label', label);
    b.title = label;
    b.innerHTML = html;
    return b;
  };

  // ---- DOM -------------------------------------------------------------------------------------

  const root = el('div', 'mui-se');
  root.setAttribute('role', 'group');
  root.setAttribute('aria-label', 'Edit sticker');

  const head = el('div', 'mui-se-head');
  const cancel = el('button', 'mui-se-text');
  cancel.type = 'button';
  cancel.textContent = 'Cancel';
  cancel.setAttribute('data-act', 'cancel');
  const title = el('span', 'mui-se-title');
  const setTitle = (position?: { index: number; total: number }): void => {
    title.textContent =
      position && position.total > 1
        ? `Edit sticker (${position.index} of ${position.total})`
        : 'Edit sticker';
  };
  setTitle(options.position);
  const done = el('button', 'mui-se-text mui-se-primary');
  done.type = 'button';
  done.textContent = 'Add';
  done.setAttribute('data-act', 'done');
  done.disabled = true;
  head.append(cancel, title, done);

  const stageWrap = el('div', 'mui-se-stagewrap');
  const loading = el('div', 'mui-se-loading');
  loading.textContent = 'Loading picture…';
  stageWrap.appendChild(loading);

  const stage = el('div', 'mui-se-stage');
  const clip = el('div', 'mui-se-clip');
  const canvas = el('canvas', 'mui-se-canvas');
  clip.appendChild(canvas);
  const shades = [0, 1, 2, 3].map(() => el('div', 'mui-se-shade'));
  clip.append(...shades);
  const cropEl = el('div', 'mui-se-crop');
  cropEl.tabIndex = 0;
  cropEl.setAttribute('role', 'group');
  cropEl.setAttribute(
    'aria-label',
    'Crop area. Arrow keys move it, Shift with arrow keys resizes it.',
  );
  for (const handle of CROP_HANDLES) {
    const h = el('div', 'mui-se-handle');
    h.setAttribute('data-handle', handle);
    cropEl.appendChild(h);
  }
  stage.append(clip, cropEl);

  const tools = el('div', 'mui-se-tools');
  const rotateLeft = iconButton('Rotate left', rotateLeftIconSvg(20));
  rotateLeft.setAttribute('data-act', 'rotate-left');
  const rotateRight = iconButton('Rotate right', rotateRightIconSvg(20));
  rotateRight.setAttribute('data-act', 'rotate-right');
  tools.append(rotateLeft, rotateRight);

  const hint = el('p', 'mui-se-hint');
  hint.setAttribute('role', 'status');
  hint.setAttribute('aria-live', 'polite');

  const modes = el('div', 'mui-se-modes');
  modes.setAttribute('role', 'radiogroup');
  modes.setAttribute('aria-label', 'Sticker style');
  const modeButtons = new Map<StickerMode, HTMLButtonElement>();
  for (const id of ['original', 'cutout', 'outlined'] as const) {
    const b = el('button', 'mui-se-mode');
    b.type = 'button';
    b.setAttribute('role', 'radio');
    b.setAttribute('data-mode', id);
    b.innerHTML = `${MODE_ICONS[id]()}<span>${MODE_LABELS[id]}</span>`;
    b.disabled = true;
    modeButtons.set(id, b);
    modes.appendChild(b);
  }

  root.append(head, stageWrap, tools, hint, modes);

  // ---- state helpers ---------------------------------------------------------------------------

  const syncModeButtons = (): void => {
    for (const [id, b] of modeButtons) {
      b.setAttribute('aria-checked', String(id === mode));
      b.tabIndex = id === mode ? 0 : -1;
    }
  };

  const currentLayers = (): StickerLayers | null => {
    if (!base) return null;
    let layers = layersCache.get(turns);
    if (!layers) {
      layers = prepareLayers(rotateQuarter(base, turns));
      layersCache.set(turns, layers);
    }
    return layers;
  };

  const shownPicture = (layers: StickerLayers): PixelImage =>
    mode === 'original' ? layers.original : layers.cutout;

  const positionCrop = (): void => {
    cropEl.style.left = `${crop.x}px`;
    cropEl.style.top = `${crop.y}px`;
    cropEl.style.width = `${crop.w}px`;
    cropEl.style.height = `${crop.h}px`;
    const [top, bottom, left, right] = shades;
    Object.assign(top.style, {
      left: '0px',
      top: '0px',
      width: `${shown.w}px`,
      height: `${crop.y}px`,
    });
    Object.assign(bottom.style, {
      left: '0px',
      top: `${crop.y + crop.h}px`,
      width: `${shown.w}px`,
      height: `${Math.max(0, shown.h - crop.y - crop.h)}px`,
    });
    Object.assign(left.style, {
      left: '0px',
      top: `${crop.y}px`,
      width: `${crop.x}px`,
      height: `${crop.h}px`,
    });
    Object.assign(right.style, {
      left: `${crop.x + crop.w}px`,
      top: `${crop.y}px`,
      width: `${Math.max(0, shown.w - crop.x - crop.w)}px`,
      height: `${crop.h}px`,
    });
  };

  const updateHint = (layers: StickerLayers): void => {
    hint.textContent =
      mode !== 'original' && !layers.cutoutWorked
        ? 'No plain background found, so the whole crop is kept.'
        : '';
  };

  const layout = (resetCrop: boolean): void => {
    const layers = currentLayers();
    if (!layers) return;
    const picture = shownPicture(layers);
    const available = options.availableWidth?.() ?? STAGE_DEFAULT_WIDTH;
    shown = fitToStage(
      { w: picture.width, h: picture.height },
      { w: Math.max(80, available), h: STAGE_MAX_HEIGHT },
    );
    stage.style.width = `${shown.w}px`;
    stage.style.height = `${shown.h}px`;
    canvas.style.width = `${shown.w}px`;
    canvas.style.height = `${shown.h}px`;
    deps.paint(canvas, picture);
    if (resetCrop) crop = fullRect(shown);
    positionCrop();
    updateHint(layers);
  };

  const setBusy = (next: boolean): void => {
    busy = next;
    const off = next || !base;
    done.disabled = off;
    rotateLeft.disabled = off;
    rotateRight.disabled = off;
    for (const b of modeButtons.values()) b.disabled = off;
  };

  const setMode = (next: StickerMode): void => {
    if (busy || !base || next === mode) return;
    mode = next;
    syncModeButtons();
    layout(false);
  };

  const rotate = (delta: number): void => {
    if (busy || !base) return;
    turns = (((turns + delta) % 4) + 4) % 4;
    layout(true);
  };

  const finish = async (): Promise<void> => {
    const layers = currentLayers();
    if (busy || !layers) return;
    setBusy(true);
    hint.textContent = 'Making sticker…';
    try {
      const picture = shownPicture(layers);
      const bounds = toPictureBounds(crop, shown, { w: picture.width, h: picture.height });
      const rendered = renderSticker(layers, bounds, mode);
      if (!rendered) {
        hint.textContent = 'Nothing is left in this crop. Try Original, or crop a bigger area.';
        return;
      }
      const sticker = await deps.encode(rendered);
      if (destroyed) return;
      options.onDone(sticker);
    } catch (error) {
      if (!destroyed) options.onError(error);
    } finally {
      if (!destroyed) setBusy(false);
    }
  };

  // ---- events ----------------------------------------------------------------------------------

  cancel.addEventListener('click', () => options.onCancel());
  done.addEventListener('click', () => void finish());
  rotateLeft.addEventListener('click', () => rotate(-1));
  rotateRight.addEventListener('click', () => rotate(1));

  for (const [id, b] of modeButtons) b.addEventListener('click', () => setMode(id));
  modes.addEventListener('keydown', (event) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    const order: StickerMode[] = ['original', 'cutout', 'outlined'];
    const at = order.indexOf(mode);
    const next = order[(at + (event.key === 'ArrowRight' ? 1 : order.length - 1)) % order.length];
    event.preventDefault();
    setMode(next);
    modeButtons.get(next)?.focus();
  });

  cropEl.addEventListener('pointerdown', (event) => {
    if (busy || !base) return;
    const target = event.target instanceof Element ? event.target : null;
    const handle = (target?.closest('[data-handle]')?.getAttribute('data-handle') ??
      'move') as CropHandle;
    drag = { handle, startX: event.clientX, startY: event.clientY, start: { ...crop } };
    try {
      cropEl.setPointerCapture?.(event.pointerId);
    } catch {
      // Synthetic events have no pointer to capture.
    }
    event.preventDefault();
  });
  cropEl.addEventListener('pointermove', (event) => {
    if (!drag) return;
    crop = dragRect(
      drag.start,
      drag.handle,
      event.clientX - drag.startX,
      event.clientY - drag.startY,
      shown,
    );
    positionCrop();
  });
  const endDrag = (): void => {
    drag = null;
  };
  cropEl.addEventListener('pointerup', endDrag);
  cropEl.addEventListener('pointercancel', endDrag);

  cropEl.addEventListener('keydown', (event) => {
    const dx = event.key === 'ArrowLeft' ? -NUDGE : event.key === 'ArrowRight' ? NUDGE : 0;
    const dy = event.key === 'ArrowUp' ? -NUDGE : event.key === 'ArrowDown' ? NUDGE : 0;
    if (dx === 0 && dy === 0) return;
    event.preventDefault();
    event.stopPropagation();
    // Shift resizes from the bottom-right corner, plain arrows move the whole box.
    crop = dragRect(crop, event.shiftKey ? 'se' : 'move', dx, dy, shown);
    positionCrop();
  });

  // ---- start -----------------------------------------------------------------------------------

  syncModeButtons();
  deps
    .decode(options.file)
    .then((picture) => {
      if (destroyed) return;
      base = picture;
      stageWrap.textContent = '';
      stageWrap.appendChild(stage);
      setBusy(false);
      layout(true);
    })
    .catch((error: unknown) => {
      if (!destroyed) options.onError(error);
    });

  return {
    element: root,
    setPosition: setTitle,
    destroy() {
      destroyed = true;
      drag = null;
      root.remove();
    },
  };
}
