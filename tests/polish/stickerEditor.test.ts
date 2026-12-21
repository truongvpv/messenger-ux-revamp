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

    it('fits the picture to the stage', async () => {
      await open();
      // 60x40 enlarged 2x (the limit) is 120x80
      expect(q('.mui-se-stage').style.width).toBe('120px');
      expect(q('.mui-se-stage').style.height).toBe('80px');
      expect(q('.mui-se-crop').style.width).toBe('120px');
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

    it('changing the style keeps the crop box where it was', async () => {
      await open();
      const crop = q('.mui-se-crop');
      pointer(crop.querySelector('[data-handle="se"]')!, 'pointerdown', 100, 100);
      pointer(crop, 'pointermove', 40, 60);
      pointer(crop, 'pointerup', 40, 60);
      const before = [crop.style.width, crop.style.height];
      mode('original').click();
      expect([crop.style.width, crop.style.height]).toEqual(before);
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
      const crop = q('.mui-se-crop');
      // squeeze the box into the top-left corner, where there is only white
      pointer(crop.querySelector('[data-handle="se"]')!, 'pointerdown', 120, 80);
      pointer(crop, 'pointermove', 20, 20);
      pointer(crop, 'pointerup', 20, 20);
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
      expect([q('.mui-se-stage').style.width, q('.mui-se-stage').style.height]).toEqual([
        '80px',
        '120px',
      ]);
      mode('original').click();
      await add();
      expect([lastEncoded().width, lastEncoded().height]).toEqual([40, 60]);

      q('[data-act="rotate-left"]').click();
      expect(q('.mui-se-stage').style.width).toBe('120px'); // back to the start
    });

    it('four quarter turns come back to the start', async () => {
      await open();
      for (let i = 0; i < 4; i++) q('[data-act="rotate-right"]').click();
      mode('original').click();
      await add();
      expect([lastEncoded().width, lastEncoded().height]).toEqual([60, 40]);
    });

    it('restarts the crop box after a turn', async () => {
      await open();
      const crop = q('.mui-se-crop');
      pointer(crop.querySelector('[data-handle="se"]')!, 'pointerdown', 100, 100);
      pointer(crop, 'pointermove', 40, 40);
      pointer(crop, 'pointerup', 40, 40);
      expect(crop.style.width).not.toBe('120px');
      q('[data-act="rotate-right"]').click();
      expect([crop.style.width, crop.style.height]).toEqual(['80px', '120px']);
    });

    it('cuts out the subject after a turn too', async () => {
      await open();
      q('[data-act="rotate-right"]').click();
      mode('cutout').click();
      await add();
      expect([lastEncoded().width, lastEncoded().height]).toEqual([20, 20]);
    });
  });

  describe('crop box', () => {
    it('dragging a corner handle crops the exported picture', async () => {
      await open();
      mode('original').click();
      const crop = q('.mui-se-crop');
      pointer(crop.querySelector('[data-handle="se"]')!, 'pointerdown', 100, 100);
      pointer(crop, 'pointermove', 40, 60); // 60 px left, 40 px up on screen
      pointer(crop, 'pointerup', 40, 60);
      expect([crop.style.width, crop.style.height]).toEqual(['60px', '40px']);
      await add();
      // the stage shows the picture at 2x, so the box is 30x20 picture pixels
      expect([lastEncoded().width, lastEncoded().height]).toEqual([30, 20]);
    });

    it('dragging the box moves it and keeps it inside the picture', async () => {
      await open();
      const crop = q('.mui-se-crop');
      pointer(crop.querySelector('[data-handle="se"]')!, 'pointerdown', 100, 100);
      pointer(crop, 'pointermove', 40, 60);
      pointer(crop, 'pointerup', 40, 60);

      pointer(crop, 'pointerdown', 10, 10);
      pointer(crop, 'pointermove', 500, 500);
      pointer(crop, 'pointerup', 500, 500);
      expect([crop.style.left, crop.style.top]).toEqual(['60px', '40px']);
      pointer(crop, 'pointerdown', 10, 10);
      pointer(crop, 'pointermove', -500, -500);
      pointer(crop, 'pointerup', -500, -500);
      expect([crop.style.left, crop.style.top]).toEqual(['0px', '0px']);
    });

    it('ignores movement when no drag has started', async () => {
      await open();
      const crop = q('.mui-se-crop');
      pointer(crop, 'pointermove', 5, 5);
      expect(crop.style.left).toBe('0px');
    });

    it('arrow keys move the box and Shift resizes it', async () => {
      await open();
      const crop = q('.mui-se-crop');
      crop.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowLeft', shiftKey: true, bubbles: true }),
      );
      expect(crop.style.width).toBe('116px');
      crop.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
      expect(crop.style.left).toBe('4px');
      crop.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', bubbles: true }));
      expect(crop.style.left).toBe('4px');
    });

    it('darkens everything outside the box', async () => {
      await open();
      const crop = q('.mui-se-crop');
      pointer(crop.querySelector('[data-handle="se"]')!, 'pointerdown', 100, 100);
      pointer(crop, 'pointermove', 40, 60);
      const [top, bottom, left, right] = Array.from(
        editor!.element.querySelectorAll<HTMLElement>('.mui-se-shade'),
      );
      expect(top.style.height).toBe('0px');
      expect(bottom.style.height).toBe('40px');
      expect(left.style.width).toBe('0px');
      expect(right.style.width).toBe('60px');
    });
  });

  describe('dialog', () => {
    it('is a modal dialog in the middle of the page', async () => {
      await open();
      expect(editor!.element.className).toBe('mui-se-overlay');
      expect(q('.mui-se').getAttribute('role')).toBe('dialog');
      expect(q('.mui-se').getAttribute('aria-modal')).toBe('true');
    });

    it('lets the stage use the dialog, not a small pop-up', async () => {
      picture = () => {
        const data = new Uint8ClampedArray(512 * 400 * 4).fill(255);
        return { data, width: 512, height: 400 };
      };
      await open({ availableWidth: undefined });
      // 1024x768 window: 512x400 enlarged to the 364px of height left for the stage
      expect(parseInt(q('.mui-se-stage').style.height, 10)).toBe(364);
      expect(parseInt(q('.mui-se-stage').style.width, 10)).toBeGreaterThan(400);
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

    it('keeps the same part of the picture selected when the window is resized', async () => {
      picture = () => ({
        data: new Uint8ClampedArray(512 * 400 * 4).fill(255),
        width: 512,
        height: 400,
      });
      await open({ availableWidth: undefined });
      const before = {
        w: parseInt(q('.mui-se-stage').style.width, 10),
        crop: parseInt(q('.mui-se-crop').style.width, 10),
      };
      expect(before.crop).toBe(before.w);
      const originalHeight = window.innerHeight;
      Object.defineProperty(window, 'innerHeight', { value: 560, configurable: true });
      try {
        window.dispatchEvent(new Event('resize'));
        const stageW = parseInt(q('.mui-se-stage').style.width, 10);
        expect(stageW).toBeLessThan(before.w);
        expect(parseInt(q('.mui-se-crop').style.width, 10)).toBe(stageW);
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
