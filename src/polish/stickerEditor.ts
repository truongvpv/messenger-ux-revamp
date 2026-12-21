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
  /** Width the stage may use. Defaults to what fits in the dialog. */
  availableWidth?: () => number;
  /** Height the stage may use. Defaults to what fits in the dialog. */
  availableHeight?: () => number;
}

export interface StickerEditor {
  /** The full-screen overlay that holds the dialog. The caller appends it to the page. */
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
  original: () => originalIconSvg(32),
  cutout: () => cutoutIconSvg(32),
  outlined: () => outlinedIconSvg(32),
};

/** Dialog width, padding and the page margin around it. Keep in step with the styles below. */
const DIALOG_MAX_WIDTH = 640;
const DIALOG_PADDING = 20;
const PAGE_MARGIN = 24;
/** The stage sits in a wrapper with room for the crop handles that stick out of it. */
const STAGE_WRAP_PADDING = 14;
/** Height of everything in the dialog except the stage: header, tools, hint, styles, gaps. */
const DIALOG_CHROME_HEIGHT = 356;
const STAGE_MIN_HEIGHT = 160;
const STAGE_MAX_HEIGHT = 520;
const NUDGE = 4;
/** Events kept inside the dialog so Messenger's own pop-up does not see a click "outside" it. */
const CONTAINED_EVENTS = [
  'pointerdown',
  'pointerup',
  'mousedown',
  'mouseup',
  'click',
  'dblclick',
  'contextmenu',
  'focusin',
  'focusout',
  'keydown',
  'keyup',
  'wheel',
] as const;

export const STICKER_EDITOR_STYLES = `
.mui-se-overlay {
  --se-bg: #242526;
  --se-text: #e4e6eb;
  --se-sub: #b0b3b8;
  --se-btn: rgba(255, 255, 255, 0.1);
  --se-btn-hover: rgba(255, 255, 255, 0.18);
  --se-accent: #2d88ff;
  /* One radius for the dialog, one for what sits near its corners: outer 20, padding 20, so the
     inner corners use half the outer radius (the floor in the concentric radius rule). */
  --se-r: 20px;
  --se-r-in: calc(var(--se-r) / 2);
  position: fixed;
  inset: 0;
  z-index: 2147483000;
  display: flex;
  align-items: center;
  justify-content: center;
  box-sizing: border-box;
  padding: ${PAGE_MARGIN}px;
  background: rgba(0, 0, 0, 0.62);
  font-family: system-ui, sans-serif;
}
html[data-mui-theme="light"] .mui-se-overlay {
  --se-bg: #ffffff;
  --se-text: #050505;
  --se-sub: #65676b;
  --se-btn: rgba(0, 0, 0, 0.06);
  --se-btn-hover: rgba(0, 0, 0, 0.12);
  --se-accent: #0866ff;
}
.mui-se {
  display: flex;
  flex-direction: column;
  gap: 14px;
  box-sizing: border-box;
  width: min(100%, ${DIALOG_MAX_WIDTH}px);
  max-height: 100%;
  overflow: auto;
  padding: ${DIALOG_PADDING}px;
  border-radius: var(--se-r);
  background: var(--se-bg);
  color: var(--se-text);
  box-shadow: 0 16px 48px rgba(0, 0, 0, 0.5);
  outline: none;
}
.mui-se-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; min-height: 36px; }
.mui-se-title { flex: 1; text-align: center; font: 600 17px/1.2 system-ui, sans-serif; color: var(--se-text); }
.mui-se-text {
  border: 0;
  border-radius: var(--se-r-in);
  padding: 9px 14px;
  background: transparent;
  color: var(--se-sub);
  font: 600 15px/1 system-ui, sans-serif;
  cursor: pointer;
}
.mui-se-text:hover:not(:disabled) { background: var(--se-btn); }
.mui-se-text:disabled { opacity: 0.5; cursor: default; }
.mui-se-primary { color: var(--se-accent); }
.mui-se-stagewrap { display: flex; justify-content: center; padding: ${STAGE_WRAP_PADDING}px; }
.mui-se-stage { position: relative; touch-action: none; user-select: none; }
.mui-se-clip {
  position: absolute;
  inset: 0;
  overflow: hidden;
  border-radius: var(--se-r-in);
  background: repeating-conic-gradient(#8c8c8c 0% 25%, #b4b4b4 0% 50%) 50% / 16px 16px;
}
.mui-se-canvas { display: block; width: 100%; height: 100%; }
.mui-se-shade { position: absolute; background: rgba(0, 0, 0, 0.55); pointer-events: none; }
.mui-se-crop {
  position: absolute;
  box-sizing: border-box;
  border: 2px solid #fff;
  border-radius: var(--se-r-in);
  cursor: move;
  outline: none;
  touch-action: none;
}
.mui-se-crop:focus-visible { outline: 2px solid var(--se-accent); outline-offset: 2px; }
.mui-se-handle { position: absolute; width: 28px; height: 28px; touch-action: none; }
.mui-se-handle::after {
  content: "";
  position: absolute;
  left: 8px;
  top: 8px;
  width: 12px;
  height: 12px;
  border-radius: 50%;
  background: #fff;
  box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.45);
}
.mui-se-handle[data-handle="nw"] { left: -15px; top: -15px; cursor: nwse-resize; }
.mui-se-handle[data-handle="n"] { left: calc(50% - 14px); top: -15px; cursor: ns-resize; }
.mui-se-handle[data-handle="ne"] { right: -15px; top: -15px; cursor: nesw-resize; }
.mui-se-handle[data-handle="e"] { right: -15px; top: calc(50% - 14px); cursor: ew-resize; }
.mui-se-handle[data-handle="se"] { right: -15px; bottom: -15px; cursor: nwse-resize; }
.mui-se-handle[data-handle="s"] { left: calc(50% - 14px); bottom: -15px; cursor: ns-resize; }
.mui-se-handle[data-handle="sw"] { left: -15px; bottom: -15px; cursor: nesw-resize; }
.mui-se-handle[data-handle="w"] { left: -15px; top: calc(50% - 14px); cursor: ew-resize; }
.mui-se-loading { display: flex; align-items: center; justify-content: center; min-height: 160px; font-size: 14px; color: var(--se-sub); }
.mui-se-tools { display: flex; justify-content: center; gap: 10px; }
.mui-se-tool {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 42px;
  height: 42px;
  border: 0;
  border-radius: 12px;
  background: var(--se-btn);
  color: var(--se-text);
  cursor: pointer;
}
.mui-se-tool:hover:not(:disabled) { background: var(--se-btn-hover); }
.mui-se-tool:disabled { opacity: 0.5; cursor: default; }
.mui-se-hint { min-height: 18px; margin: 0; text-align: center; font-size: 13px; line-height: 1.3; color: var(--se-sub); }
.mui-se-modes {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;
  width: min(100%, 372px);
  margin: 0 auto;
}
.mui-se-mode {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  box-sizing: border-box;
  aspect-ratio: 1 / 1;
  min-width: 0;
  padding: 8px;
  border: 2px solid transparent;
  border-radius: 14px;
  background: var(--se-btn);
  color: var(--se-sub);
  font: 600 13px/1.15 system-ui, sans-serif;
  text-align: center;
  cursor: pointer;
  transition: background-color 0.12s ease, border-color 0.12s ease, color 0.12s ease;
}
.mui-se-mode:hover:not(:disabled) { background: var(--se-btn-hover); }
.mui-se-mode[aria-checked="true"] { border-color: var(--se-accent); color: var(--se-text); }
.mui-se-mode:disabled { opacity: 0.5; cursor: default; }
.mui-se-mode:focus-visible,
.mui-se-tool:focus-visible,
.mui-se-text:focus-visible { outline: 2px solid var(--se-accent); outline-offset: 2px; }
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

  const win = doc.defaultView ?? window;
  const overlay = el('div', 'mui-se-overlay');
  const root = el('div', 'mui-se');
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-modal', 'true');
  root.setAttribute('aria-label', 'Edit sticker');
  root.tabIndex = -1;
  overlay.appendChild(root);
  const previousFocus = doc.activeElement instanceof HTMLElement ? doc.activeElement : null;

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
    const before = shown;
    const dialogWidth = Math.min(win.innerWidth - PAGE_MARGIN * 2, DIALOG_MAX_WIDTH);
    const availableW =
      options.availableWidth?.() ?? dialogWidth - DIALOG_PADDING * 2 - STAGE_WRAP_PADDING * 2;
    const availableH =
      options.availableHeight?.() ??
      Math.min(
        STAGE_MAX_HEIGHT,
        Math.max(STAGE_MIN_HEIGHT, win.innerHeight - PAGE_MARGIN * 2 - DIALOG_CHROME_HEIGHT),
      );
    shown = fitToStage(
      { w: picture.width, h: picture.height },
      { w: Math.max(80, availableW), h: Math.max(80, availableH) },
    );
    stage.style.width = `${shown.w}px`;
    stage.style.height = `${shown.h}px`;
    canvas.style.width = `${shown.w}px`;
    canvas.style.height = `${shown.h}px`;
    deps.paint(canvas, picture);
    if (resetCrop) {
      crop = fullRect(shown);
    } else if (before.w > 0 && before.h > 0) {
      // The stage changed size (the window was resized): keep the same part of the picture selected.
      const sx = shown.w / before.w;
      const sy = shown.h / before.h;
      crop = { x: crop.x * sx, y: crop.y * sy, w: crop.w * sx, h: crop.h * sy };
    }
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

  for (const type of CONTAINED_EVENTS) overlay.addEventListener(type, (e) => e.stopPropagation());

  overlay.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      if (!busy) options.onCancel();
      return;
    }
    if (event.key !== 'Tab') return;
    // Keep Tab inside the dialog.
    const focusable = Array.from(
      root.querySelectorAll<HTMLElement>('button:not(:disabled), [tabindex]:not([tabindex="-1"])'),
    );
    if (focusable.length === 0) {
      event.preventDefault();
      return;
    }
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    const at = doc.activeElement;
    if (event.shiftKey && (at === first || at === root)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && at === last) {
      event.preventDefault();
      first.focus();
    }
  });

  const onResize = (): void => {
    if (base && !destroyed) layout(false);
  };
  win.addEventListener('resize', onResize);

  // ---- start -----------------------------------------------------------------------------------

  setTimeout(() => {
    if (!destroyed && !root.contains(doc.activeElement)) root.focus();
  }, 0);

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
    element: overlay,
    setPosition: setTitle,
    destroy() {
      destroyed = true;
      drag = null;
      win.removeEventListener('resize', onResize);
      const hadFocus = root.contains(doc.activeElement);
      overlay.remove();
      if (hadFocus && previousFocus?.isConnected) previousFocus.focus();
    },
  };
}
