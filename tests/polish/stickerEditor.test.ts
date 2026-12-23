// SPDX-FileCopyrightText: 2026 Judas Desloria
// SPDX-License-Identifier: MIT

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  createStickerEditor,
  MODE_LABELS,
  type StickerEditor,
  type StickerEditorDeps,
  type StickerEditorOptions,
} from '../../src/polish/stickerEditor';
import {
  createPixelImage,
  type EncodedSticker,
  type PixelImage,
} from '../../src/shared/stickerImage';

const WHITE = [255, 255, 255, 255];
const RED = [220, 30, 30, 255];

/** A 60x40 white photo with a 20x20 red subject in the middle. */
function photo(): PixelImage {
  const img = createPixelImage(60, 40);
  for (let p = 0; p < 60 * 40; p++) img.data.set(WHITE, p * 4);
  for (let y = 10; y < 30; y++) for (let x = 20; x < 40; x++) img.data.set(RED, (y * 60 + x) * 4);
  return img;
}

function noise(): PixelImage {
  const img = createPixelImage(40, 40);
  for (let p = 0; p < 1600; p++) {
    img.data.set([(p * 37) % 256, (p * 91) % 256, (p * 13) % 256, 255], p * 4);
  }
  return img;
}

const flush = async (): Promise<void> => {
  await vi.advanceTimersByTimeAsync(0);
};

describe('polish/stickerEditor', () => {
  let editor: StickerEditor | null = null;
  let encoded: PixelImage[];
  let deps: StickerEditorDeps;
  let picture: () => PixelImage;
  const onDone = vi.fn();
  const onCancel = vi.fn();
  const onError = vi.fn();

  const q = <T extends HTMLElement = HTMLElement>(sel: string): T => {
    const el = editor?.element.querySelector<T>(sel);
    if (!el) throw new Error(`missing ${sel}`);
    return el;
  };

  const open = async (extra: Partial<StickerEditorOptions> = {}): Promise<void> => {
    editor = createStickerEditor(
      document,
      {
        file: new File(['x'], 'a.png', { type: 'image/png' }),
        onDone,
        onCancel,
        onError,
        availableWidth: () => 240,
        ...extra,
      },
      deps,
    );
    document.body.appendChild(editor.element);
    await flush();
  };

  /** Sets the Zoom slider the way a person dragging it would. */
  const zoomTo = (value: number): void => {
    const input = q<HTMLInputElement>('.mui-se-zoom-input');
    input.value = String(value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  };
  const mode = (id: string): HTMLButtonElement => q<HTMLButtonElement>(`[data-mode="${id}"]`);
  const add = async (): Promise<void> => {
    q('[data-act="done"]').click();
    await flush();
  };
  const lastEncoded = (): PixelImage => encoded[encoded.length - 1];
  const pointer = (target: Element, type: string, x: number, y: number): void => {
    target.dispatchEvent(
      new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y }),
    );
  };

  beforeEach(() => {
    vi.useFakeTimers();
    encoded = [];
    picture = photo;
    deps = {
      decode: vi.fn(async () => picture()),
      encode: vi.fn(async (image: PixelImage) => {
        encoded.push(image);
        return {
          blob: new Blob(['png'], { type: 'image/png' }),
          width: image.width,
          height: image.height,
        };
      }),
      paint: vi.fn(),
    };
  });

  afterEach(() => {
    editor?.destroy();
    editor = null;
    vi.useRealTimers();
    document.body.innerHTML = '';
  });

  describe('look', () => {
    it('has three square style buttons, each with an icon and an English name underneath', async () => {
      await open();
      const buttons = Array.from(editor!.element.querySelectorAll<HTMLElement>('[data-mode]'));
      expect(buttons.map((b) => b.getAttribute('data-mode'))).toEqual([
        'original',
        'cutout',
        'outlined',
      ]);
      expect(buttons.map((b) => b.querySelector('span')?.textContent)).toEqual([
        'Original',
        'No outline',
        'Outlined',
      ]);
      expect(MODE_LABELS).toEqual({
        original: 'Original',
        cutout: 'No outline',
        outlined: 'Outlined',
      });
      for (const b of buttons) {
        expect(b.querySelector('svg')).not.toBeNull();
        expect(b.getAttribute('role')).toBe('radio');
        // the label sits below the icon
        expect(b.firstElementChild?.tagName.toLowerCase()).toBe('svg');
        expect(b.lastElementChild?.tagName.toLowerCase()).toBe('span');
      }
    });

    it('starts on Outlined', async () => {
      await open();
      expect(mode('outlined').getAttribute('aria-checked')).toBe('true');
      expect(mode('original').getAttribute('aria-checked')).toBe('false');
      expect(mode('cutout').getAttribute('aria-checked')).toBe('false');
    });

    it('is in English whatever the page language is', async () => {
      document.documentElement.lang = 'vi';
      await open();
      const text = editor!.element.textContent ?? '';
      expect(text).toContain('Cancel');
      expect(text).toContain('Add');
      expect(text).toContain('Edit sticker');
      expect(editor!.element.querySelector('[aria-label="Rotate left"]')).not.toBeNull();
      expect(editor!.element.querySelector('[aria-label="Rotate right"]')).not.toBeNull();
      document.documentElement.lang = '';
    });

    it('waits for the picture before anything can be pressed', async () => {
      let release: (img: PixelImage) => void = () => undefined;
      deps.decode = vi.fn(() => new Promise<PixelImage>((resolve) => (release = resolve)));
      await open();
      expect(q('.mui-se-loading').textContent).toContain('Loading');
      expect(q<HTMLButtonElement>('[data-act="done"]').disabled).toBe(true);
      expect(mode('outlined').disabled).toBe(true);
      release(photo());
      await flush();
      expect(editor!.element.querySelector('.mui-se-loading')).toBeNull();
      expect(q<HTMLButtonElement>('[data-act="done"]').disabled).toBe(false);
      expect(mode('outlined').disabled).toBe(false);
    });

    it('shows which picture of several this is', async () => {
      await open({ position: { index: 2, total: 3 } });
      expect(q('.mui-se-title').textContent).toBe('Edit sticker (2 of 3)');
    });

    it('shows the whole picture inside a square frame', async () => {
      await open();
      // availableWidth is 240: the frame is 240x240 and the 60x40 picture fills its width
      expect([q('.mui-se-frame').style.width, q('.mui-se-frame').style.height]).toEqual([
        '240px',
        '240px',
      ]);
      const canvas = q('.mui-se-canvas');
      expect([canvas.style.width, canvas.style.height]).toEqual(['240px', '160px']);
      expect([canvas.style.left, canvas.style.top]).toEqual(['0px', '40px']);
      expect(q('.mui-se-zoom-value').textContent).toBe('100%');
      expect(deps.paint).toHaveBeenCalled();
    });
  });

  describe('styles', () => {
    it('Outlined cuts the background, trims and draws a ring', async () => {
      await open();
      await add();
      const out = lastEncoded();
      expect(out.width).toBeGreaterThan(20);
      expect(out.width).toBe(out.height);
      expect(out.data[3]).toBe(0); // see-through corner
      const centre = (Math.floor(out.height / 2) * out.width + Math.floor(out.width / 2)) * 4;
      expect(Array.from(out.data.slice(centre, centre + 4))).toEqual(RED);
      expect(onDone).toHaveBeenCalledTimes(1);
      expect(onDone.mock.calls[0][0]).toMatchObject({ width: out.width, height: out.height });
    });

    it('No outline trims to the subject and adds no ring', async () => {
      await open();
      mode('cutout').click();
      await add();
      expect([lastEncoded().width, lastEncoded().height]).toEqual([20, 20]);
    });

    it('Original keeps the whole crop untouched', async () => {
      await open();
      mode('original').click();
      await add();
      expect([lastEncoded().width, lastEncoded().height]).toEqual([60, 40]);
      expect(Array.from(lastEncoded().data.slice(0, 4))).toEqual(WHITE);
    });

    it('changing the style keeps the zoom and position', async () => {
      await open();
      zoomTo(2);
      const before = [q('.mui-se-canvas').style.left, q('.mui-se-canvas').style.width];
      mode('original').click();
      expect([q('.mui-se-canvas').style.left, q('.mui-se-canvas').style.width]).toEqual(before);
      expect(q('.mui-se-zoom-value').textContent).toBe('200%');
    });

    it('tells the user when there was no plain background to remove', async () => {
      picture = noise;
      await open();
      mode('cutout').click();
      expect(q('.mui-se-hint').textContent).toContain('No plain background');
      mode('original').click();
      expect(q('.mui-se-hint').textContent).toBe('');
    });

    it('does not complete a crop that has nothing but background in it', async () => {
      await open();
      mode('cutout').click();
      zoomTo(4);
      // zoomed in and dragged to the top-left corner, where there is only white
      const frame = q('.mui-se-frame');
      pointer(frame, 'pointerdown', 100, 100);
      pointer(frame, 'pointermove', 9000, 9000);
      pointer(frame, 'pointerup', 9000, 9000);
      await add();
      expect(onDone).not.toHaveBeenCalled();
      expect(q('.mui-se-hint').textContent).toContain('Nothing is left');
      // and the editor is usable again
      expect(q<HTMLButtonElement>('[data-act="done"]').disabled).toBe(false);
    });

    it('supports arrow keys on the style buttons', async () => {
      await open();
      mode('outlined').dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }),
      );
      expect(mode('cutout').getAttribute('aria-checked')).toBe('true');
      mode('cutout').dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }),
      );
      expect(mode('original').getAttribute('aria-checked')).toBe('true');
      mode('original').dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }),
      );
      expect(mode('outlined').getAttribute('aria-checked')).toBe('true'); // wraps around
    });
  });

  describe('rotate', () => {
    it('turns the picture a quarter each way and swaps the stage sides', async () => {
      await open();
      q('[data-act="rotate-right"]').click();
      // 40x60 now: the tall picture fills the frame's height and has bands left and right
      expect([q('.mui-se-canvas').style.width, q('.mui-se-canvas').style.height]).toEqual([
        '160px',
        '240px',
      ]);
      mode('original').click();
      await add();
      expect([lastEncoded().width, lastEncoded().height]).toEqual([40, 60]);

      q('[data-act="rotate-left"]').click();
      expect(q('.mui-se-canvas').style.width).toBe('240px'); // back to the start
    });

    it('four quarter turns come back to the start', async () => {
      await open();
      for (let i = 0; i < 4; i++) q('[data-act="rotate-right"]').click();
      mode('original').click();
      await add();
      expect([lastEncoded().width, lastEncoded().height]).toEqual([60, 40]);
    });

    it('shows the whole picture again after a turn', async () => {
      await open();
      zoomTo(3);
      expect(q('.mui-se-zoom-value').textContent).toBe('300%');
      q('[data-act="rotate-right"]').click();
      expect(q('.mui-se-zoom-value').textContent).toBe('100%');
    });

    it('cuts out the subject after a turn too', async () => {
      await open();
      q('[data-act="rotate-right"]').click();
      mode('cutout').click();
      await add();
      expect([lastEncoded().width, lastEncoded().height]).toEqual([20, 20]);
    });
  });

  describe('frame', () => {
    // 60x40 picture in a 240 frame: 4 screen pixels per picture pixel at zoom 1, 8 at zoom 2.
    it('crops to what is inside the frame after zooming in', async () => {
      await open();
      mode('original').click();
      zoomTo(2);
      await add();
      // the frame covers 240 / 8 = 30 picture pixels each way
      expect([lastEncoded().width, lastEncoded().height]).toEqual([30, 30]);
    });

    it('keeps the whole picture when nothing was zoomed', async () => {
      await open();
      mode('original').click();
      await add();
      expect([lastEncoded().width, lastEncoded().height]).toEqual([60, 40]);
    });

    it('dragging moves the picture under the frame', async () => {
      await open();
      zoomTo(2);
      const frame = q('.mui-se-frame');
      const left = (): number => parseFloat(q('.mui-se-canvas').style.left);
      const start = left();
      pointer(frame, 'pointerdown', 100, 100);
      pointer(frame, 'pointermove', 140, 100);
      expect(left()).toBe(start + 40);
      expect(frame.getAttribute('data-dragging')).toBe('true');
      pointer(frame, 'pointerup', 140, 100);
      expect(frame.hasAttribute('data-dragging')).toBe(false);
    });

    it('moves the part that is exported', async () => {
      await open();
      mode('original').click();
      zoomTo(2);
      const frame = q('.mui-se-frame');
      pointer(frame, 'pointerdown', 100, 100);
      pointer(frame, 'pointermove', 5000, 100); // as far right as the mouse goes
      pointer(frame, 'pointerup', 5000, 100);
      await add();
      // dragged to the left edge of the picture: the left 30 columns, all the white and no red
      const out = lastEncoded();
      expect([out.width, out.height]).toEqual([30, 30]);
      const at = (x: number, y: number): number[] =>
        Array.from(out.data.slice((y * out.width + x) * 4, (y * out.width + x) * 4 + 4));
      expect(at(0, 0)).toEqual(WHITE);
      expect(at(25, 15)).toEqual(RED); // the red subject starts at column 20
    });

    it('stops at the picture edge however far the mouse goes', async () => {
      await open();
      zoomTo(2);
      const frame = q('.mui-se-frame');
      pointer(frame, 'pointerdown', 100, 100);
      pointer(frame, 'pointermove', 9000, 9000);
      expect(parseFloat(q('.mui-se-canvas').style.left)).toBeLessThanOrEqual(0);
      expect(parseFloat(q('.mui-se-canvas').style.top)).toBeLessThanOrEqual(0);
    });

    it('lets go when the button is released outside the dialog', async () => {
      await open();
      zoomTo(2);
      const frame = q('.mui-se-frame');
      pointer(frame, 'pointerdown', 100, 100);
      pointer(frame, 'pointermove', 120, 100);
      // released far away, over the page behind the dialog
      pointer(document.body, 'pointerup', 900, 700);
      expect(frame.hasAttribute('data-dragging')).toBe(false);
      const at = q('.mui-se-canvas').style.left;
      pointer(document.body, 'pointermove', 300, 300);
      expect(q('.mui-se-canvas').style.left).toBe(at);
    });

    it('lets go when the pointer is cancelled or the window loses focus', async () => {
      await open();
      zoomTo(2);
      const frame = q('.mui-se-frame');
      pointer(frame, 'pointerdown', 100, 100);
      window.dispatchEvent(new Event('pointercancel'));
      expect(frame.hasAttribute('data-dragging')).toBe(false);
      pointer(frame, 'pointerdown', 100, 100);
      window.dispatchEvent(new Event('blur'));
      expect(frame.hasAttribute('data-dragging')).toBe(false);
    });

    it('lets go when a move arrives with no button held', async () => {
      await open();
      zoomTo(2);
      const frame = q('.mui-se-frame');
      pointer(frame, 'pointerdown', 100, 100);
      const move = new MouseEvent('pointermove', {
        bubbles: true,
        clientX: 150,
        clientY: 100,
        buttons: 0,
      });
      Object.defineProperty(move, 'pointerType', { value: 'mouse' });
      const at = q('.mui-se-canvas').style.left;
      document.body.dispatchEvent(move);
      expect(frame.hasAttribute('data-dragging')).toBe(false);
      expect(q('.mui-se-canvas').style.left).toBe(at);
    });

    it('ignores movement when no drag has started', async () => {
      await open();
      zoomTo(2);
      const at = q('.mui-se-canvas').style.left;
      pointer(q('.mui-se-frame'), 'pointermove', 5, 5);
      expect(q('.mui-se-canvas').style.left).toBe(at);
    });

    it('ignores a drag started with another mouse button', async () => {
      await open();
      zoomTo(2);
      q('.mui-se-frame').dispatchEvent(
        new MouseEvent('pointerdown', { bubbles: true, button: 2, clientX: 1, clientY: 1 }),
      );
      expect(q('.mui-se-frame').hasAttribute('data-dragging')).toBe(false);
    });

    it('stops following the mouse once the dialog is closed mid-drag', async () => {
      await open();
      zoomTo(2);
      const frame = q('.mui-se-frame');
      const canvas = q('.mui-se-canvas');
      pointer(frame, 'pointerdown', 100, 100);
      editor!.destroy();
      const at = canvas.style.left;
      pointer(document.body, 'pointermove', 300, 300);
      expect(canvas.style.left).toBe(at);
    });

    it('the scroll wheel zooms and does not scroll the page', async () => {
      await open();
      const wheel = new WheelEvent('wheel', { deltaY: -200, bubbles: true, cancelable: true });
      q('.mui-se-frame').dispatchEvent(wheel);
      expect(wheel.defaultPrevented).toBe(true);
      expect(parseInt(q('.mui-se-zoom-value').textContent!, 10)).toBeGreaterThan(100);
      q('.mui-se-frame').dispatchEvent(
        new WheelEvent('wheel', { deltaY: 100000, bubbles: true, cancelable: true }),
      );
      expect(q('.mui-se-zoom-value').textContent).toBe('100%'); // never below the whole picture
    });

    it('the Zoom slider zooms between 100% and 400%', async () => {
      await open();
      zoomTo(4);
      expect(q('.mui-se-zoom-value').textContent).toBe('400%');
      zoomTo(9);
      expect(q('.mui-se-zoom-value').textContent).toBe('400%');
      zoomTo(0);
      expect(q('.mui-se-zoom-value').textContent).toBe('100%');
    });

    it('arrow keys move the picture and plus and minus zoom', async () => {
      await open();
      zoomTo(2);
      const frame = q('.mui-se-frame');
      const left = (): number => parseFloat(q('.mui-se-canvas').style.left);
      const start = left();
      frame.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
      expect(left()).toBe(start + 8);
      frame.dispatchEvent(new KeyboardEvent('keydown', { key: '+', bubbles: true }));
      expect(q('.mui-se-zoom-value').textContent).toBe('225%');
      frame.dispatchEvent(new KeyboardEvent('keydown', { key: '-', bubbles: true }));
      expect(q('.mui-se-zoom-value').textContent).toBe('200%');
      const other = new KeyboardEvent('keydown', { key: 'a', bubbles: true, cancelable: true });
      frame.dispatchEvent(other);
      expect(other.defaultPrevented).toBe(false);
    });

    it('cannot be used before the picture arrives', async () => {
      let release: (img: PixelImage) => void = () => undefined;
      deps.decode = vi.fn(() => new Promise<PixelImage>((resolve) => (release = resolve)));
      await open();
      expect(document.querySelector('.mui-se-frame')).toBeNull();
      expect(q<HTMLInputElement>('.mui-se-zoom-input').disabled).toBe(true);
      release(photo());
      await flush();
      expect(q<HTMLInputElement>('.mui-se-zoom-input').disabled).toBe(false);
    });
  });

  describe('dialog', () => {
    it('is a modal dialog in the middle of the page', async () => {
      await open();
      expect(editor!.element.className).toBe('mui-se-overlay');
      expect(q('.mui-se').getAttribute('role')).toBe('dialog');
      expect(q('.mui-se').getAttribute('aria-modal')).toBe('true');
    });

    it('lets the frame use the dialog, not a small pop-up', async () => {
      await open({ availableWidth: undefined });
      // 1024x768 window: 768 - 48 - 330 leaves 390 for the frame, narrower than the 480 of the dialog
      expect(q('.mui-se-frame').style.width).toBe('390px');
      expect(q('.mui-se-frame').style.height).toBe('390px');
    });

    it('keeps clicks and keys inside, so the pop-up under it does not close', async () => {
      await open();
      const seen: string[] = [];
      for (const type of ['click', 'mousedown', 'pointerdown', 'keydown', 'focusin']) {
        document.addEventListener(type, () => seen.push(type));
      }
      q('.mui-se-title').click();
      q('.mui-se-title').dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
      q('.mui-se-title').dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));
      q('.mui-se-title').dispatchEvent(new KeyboardEvent('keydown', { key: 'a', bubbles: true }));
      q('.mui-se-title').dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
      expect(seen).toEqual([]);
    });

    it('Escape cancels', async () => {
      await open();
      q('.mui-se').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      expect(onCancel).toHaveBeenCalledTimes(1);
    });

    it('Escape does nothing while the sticker is being made', async () => {
      deps.encode = vi.fn(() => new Promise<EncodedSticker>(() => undefined));
      await open();
      q('[data-act="done"]').click();
      q('.mui-se').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      expect(onCancel).not.toHaveBeenCalled();
    });

    it('keeps Tab inside the dialog', async () => {
      await open();
      const buttons = Array.from(
        q('.mui-se').querySelectorAll<HTMLElement>('button:not(:disabled)'),
      );
      const last = buttons[buttons.length - 1];
      last.focus();
      const forward = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
      last.dispatchEvent(forward);
      expect(forward.defaultPrevented).toBe(true);
      expect(document.activeElement).toBe(buttons[0]);

      const back = new KeyboardEvent('keydown', {
        key: 'Tab',
        shiftKey: true,
        bubbles: true,
        cancelable: true,
      });
      buttons[0].dispatchEvent(back);
      expect(back.defaultPrevented).toBe(true);
      expect(document.activeElement).toBe(last);
    });

    it('takes focus when it opens and gives it back when it closes', async () => {
      const opener = document.createElement('button');
      document.body.appendChild(opener);
      opener.focus();
      await open();
      await vi.advanceTimersByTimeAsync(5);
      expect(q('.mui-se').contains(document.activeElement)).toBe(true);
      editor!.destroy();
      expect(document.activeElement).toBe(opener);
    });

    it('keeps the zoom when the window is resized and fits the frame to it', async () => {
      await open({ availableWidth: undefined });
      zoomTo(2);
      expect(q('.mui-se-frame').style.width).toBe('390px');
      const originalHeight = window.innerHeight;
      Object.defineProperty(window, 'innerHeight', { value: 560, configurable: true });
      try {
        window.dispatchEvent(new Event('resize'));
        expect(q('.mui-se-frame').style.width).toBe('182px'); // 560 - 48 - 330
        expect(q('.mui-se-zoom-value').textContent).toBe('200%');
      } finally {
        Object.defineProperty(window, 'innerHeight', { value: originalHeight, configurable: true });
      }
    });

    it('stops listening for resizes once closed', async () => {
      await open();
      const calls = (deps.paint as ReturnType<typeof vi.fn>).mock.calls.length;
      editor!.destroy();
      window.dispatchEvent(new Event('resize'));
      expect((deps.paint as ReturnType<typeof vi.fn>).mock.calls.length).toBe(calls);
    });
  });

  describe('leaving', () => {
    it('Cancel calls back and saves nothing', async () => {
      await open();
      q('[data-act="cancel"]').click();
      expect(onCancel).toHaveBeenCalledTimes(1);
      expect(onDone).not.toHaveBeenCalled();
    });

    it('reports a picture that cannot be opened', async () => {
      deps.decode = vi.fn(async () => {
        throw new Error('not an image');
      });
      await open();
      expect(onError).toHaveBeenCalledTimes(1);
    });

    it('reports a failure while making the sticker and can be used again', async () => {
      deps.encode = vi.fn(async () => {
        throw new Error('no canvas');
      });
      await open();
      await add();
      expect(onError).toHaveBeenCalledTimes(1);
      expect(q<HTMLButtonElement>('[data-act="done"]').disabled).toBe(false);
    });

    it('ignores a second press of Add while the first is still being made', async () => {
      let release: () => void = () => undefined;
      deps.encode = vi.fn(
        (image: PixelImage) =>
          new Promise<EncodedSticker>((resolve) => {
            release = () =>
              resolve({ blob: new Blob(['x']), width: image.width, height: image.height });
          }),
      );
      await open();
      q('[data-act="done"]').click();
      q('[data-act="done"]').click();
      expect(deps.encode).toHaveBeenCalledTimes(1);
      release();
      await flush();
      expect(onDone).toHaveBeenCalledTimes(1);
    });

    it('does nothing when closed before the picture arrives', async () => {
      let release: (img: PixelImage) => void = () => undefined;
      deps.decode = vi.fn(() => new Promise<PixelImage>((resolve) => (release = resolve)));
      await open();
      editor!.destroy();
      release(photo());
      await flush();
      expect(deps.paint).not.toHaveBeenCalled();
      expect(onError).not.toHaveBeenCalled();
    });
  });
});
