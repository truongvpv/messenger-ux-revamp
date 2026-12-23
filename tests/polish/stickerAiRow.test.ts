// SPDX-FileCopyrightText: 2026 Judas Desloria
// SPDX-License-Identifier: MIT

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  createStickerEditor,
  type StickerEditor,
  type StickerEditorDeps,
} from '../../src/polish/stickerEditor';
import { createPixelImage, type PixelImage } from '../../src/shared/stickerImage';
import {
  BackgroundRemovalFailure,
  type BackgroundRemoval,
  type RemovalProgress,
} from '../../src/bgremoval/client';

const WHITE = [255, 255, 255, 255];
const RED = [220, 30, 30, 255];

function photo(): PixelImage {
  const img = createPixelImage(60, 40);
  for (let p = 0; p < 60 * 40; p++) img.data.set(WHITE, p * 4);
  for (let y = 10; y < 30; y++) for (let x = 20; x < 40; x++) img.data.set(RED, (y * 60 + x) * 4);
  return img;
}

/** What the model returns: the subject kept, the rest see-through. */
function cutout(): PixelImage {
  const img = photo();
  for (let p = 0; p < 60 * 40; p++) {
    const x = p % 60;
    const y = Math.floor(p / 60);
    if (!(x >= 20 && x < 40 && y >= 10 && y < 30)) img.data[p * 4 + 3] = 0;
  }
  return img;
}

const flush = async (): Promise<void> => {
  await vi.advanceTimersByTimeAsync(0);
};

describe('polish/stickerEditor: remove the background with the AI model', () => {
  let editor: StickerEditor | null = null;
  let deps: StickerEditorDeps;
  let decoded: PixelImage[];
  let removal: BackgroundRemoval & {
    isReady: ReturnType<typeof vi.fn>;
    remove: ReturnType<typeof vi.fn>;
  };
  const onDone = vi.fn();
  const onCancel = vi.fn();

  const q = <T extends HTMLElement = HTMLElement>(sel: string): T => {
    const el = editor?.element.querySelector<T>(sel);
    if (!el) throw new Error(`missing ${sel}`);
    return el;
  };
  const row = (): HTMLElement => q('.mui-se-ai');
  const open = async (withRemoval = true): Promise<void> => {
    editor = createStickerEditor(
      document,
      {
        file: new File(['x'], 'a.png', { type: 'image/png' }),
        onDone,
        onCancel,
        onError: vi.fn(),
        availableWidth: () => 240,
        backgroundRemoval: withRemoval ? removal : undefined,
      },
      deps,
    );
    document.body.appendChild(editor.element);
    await flush();
  };

  beforeEach(() => {
    vi.useFakeTimers();
    decoded = [photo(), cutout()];
    deps = {
      // the first picture is the one that was picked, the next one is what the model returned
      decode: vi.fn(async () => decoded.shift() ?? cutout()),
      encode: vi.fn(async (image: PixelImage) => ({
        blob: new Blob(['png'], { type: 'image/png' }),
        width: image.width,
        height: image.height,
      })),
      paint: vi.fn(),
    };
    removal = {
      isReady: vi.fn(async () => true),
      remove: vi.fn(async () => new Blob(['cut'], { type: 'image/png' })),
    };
  });

  afterEach(() => {
    editor?.destroy();
    editor = null;
    vi.useRealTimers();
    document.body.innerHTML = '';
    onDone.mockReset();
    onCancel.mockReset();
  });

  it('has no row when nothing can remove backgrounds', async () => {
    await open(false);
    expect(editor!.element.querySelector('.mui-se-ai')).toBeNull();
  });

  it('shows a ready row that is locked until the picture has arrived', async () => {
    let release: (img: PixelImage) => void = () => undefined;
    deps.decode = vi.fn(() => new Promise<PixelImage>((resolve) => (release = resolve)));
    await open();
    expect(row().getAttribute('data-state')).toBe('ready');
    expect(q<HTMLButtonElement>('[data-act="remove"]').disabled).toBe(true);
    release(photo());
    await flush();
    expect(q<HTMLButtonElement>('[data-act="remove"]').disabled).toBe(false);
  });

  it('asks before downloading when the model is not on the device, and does nothing on "Not now"', async () => {
    removal.isReady = vi.fn(async () => false);
    await open();
    q('[data-act="remove"]').click();
    await flush();
    expect(row().getAttribute('data-state')).toBe('asking');
    expect(row().textContent).toContain('44 MB');
    expect(removal.remove).not.toHaveBeenCalled();
    q('[data-act="not-now"]').click();
    expect(row().getAttribute('data-state')).toBe('ready');
    expect(removal.remove).not.toHaveBeenCalled();
  });

  it('downloads after "Download", shows the progress, and applies the cut-out', async () => {
    removal.isReady = vi.fn(async () => false);
    let report: (p: RemovalProgress) => void = () => undefined;
    let finish: (blob: Blob) => void = () => undefined;
    removal.remove = vi.fn((_blob: Blob, options: { onProgress?: typeof report }) => {
      report = options.onProgress as typeof report;
      return new Promise<Blob>((resolve) => (finish = resolve));
    });
    await open();
    q('[data-act="remove"]').click();
    await flush();
    q('[data-act="download"]').click();
    await flush();

    expect(removal.remove.mock.calls[0]?.[1]).toMatchObject({ download: true });
    expect(row().getAttribute('data-state')).toBe('working');
    // while it works, the picture cannot be changed under it
    expect(q<HTMLButtonElement>('[data-act="done"]').disabled).toBe(true);
    expect(q<HTMLButtonElement>('[data-act="rotate-left"]').disabled).toBe(true);

    report({ phase: 'download', done: 22_174_470, total: 44_348_940 });
    expect(row().textContent).toContain('22 of 44 MB');
    expect(q('.mui-se-ai-bar').getAttribute('aria-valuenow')).toBe('50');
    report({ phase: 'run', done: 3, total: 4 });
    expect(row().textContent).toContain('Removing the background');
    expect(q('.mui-se-ai-bar').getAttribute('aria-valuenow')).toBe('75');

    finish(new Blob(['cut'], { type: 'image/png' }));
    await flush();
    expect(row().getAttribute('data-state')).toBe('done');
    expect(row().textContent).toContain('Background removed');
    expect(q<HTMLButtonElement>('[data-act="done"]').disabled).toBe(false);
  });

  it('goes straight to work without asking when the model is already there', async () => {
    await open();
    q('[data-act="remove"]').click();
    await flush();
    expect(removal.remove.mock.calls[0]?.[1]).toMatchObject({ download: false });
    expect(row().getAttribute('data-state')).toBe('done');
  });

  it('uses the model\'s cut-out in "No outline" and "Outlined", and "Original" still shows the picture', async () => {
    await open();
    q('[data-act="remove"]').click();
    await flush();
    // "No plain background found" is no longer true once the model has done its work
    expect(q('.mui-se-hint').textContent).not.toContain('No plain background');
    q('[data-act="done"]').click();
    await flush();
    const sticker = onDone.mock.calls[0]?.[0];
    expect(sticker).toBeTruthy();
    const encoded = (deps.encode as ReturnType<typeof vi.fn>).mock.calls.at(-1)?.[0] as PixelImage;
    // outlined: trimmed to the 20x20 subject plus its outline, with see-through corners
    expect(encoded.width).toBeLessThan(60);
    expect(encoded.data[3]).toBe(0);
  });

  it('puts the plain-background result back on Undo', async () => {
    // a busy picture has no plain background, so Undo is back to "the whole crop is kept"
    const busy = createPixelImage(40, 40);
    for (let p = 0; p < 1600; p++)
      busy.data.set([(p * 37) % 256, (p * 91) % 256, (p * 13) % 256, 255], p * 4);
    const cut = createPixelImage(40, 40);
    cut.data.set(busy.data);
    cut.data[3] = 0;
    decoded = [busy, cut];
    await open();
    q('[data-act="remove"]').click();
    await flush();
    expect(q('.mui-se-hint').textContent).toContain('Adjust the crop');
    q('[data-act="undo"]').click();
    expect(row().getAttribute('data-state')).toBe('ready');
    expect(q('.mui-se-hint').textContent).toContain('No plain background');
  });

  it('says so and stays usable when the download fails', async () => {
    removal.isReady = vi.fn(async () => false);
    removal.remove = vi.fn(async () => {
      throw new BackgroundRemovalFailure('offline', 'Failed to fetch');
    });
    await open();
    q('[data-act="remove"]').click();
    await flush();
    q('[data-act="download"]').click();
    await flush();
    expect(row().getAttribute('data-state')).toBe('ready');
    expect(q('.mui-se-hint').textContent).toContain('Check your connection');
    expect(q<HTMLButtonElement>('[data-act="done"]').disabled).toBe(false);
  });

  it('says it could not remove the background on any other failure', async () => {
    removal.remove = vi.fn(async () => {
      throw new BackgroundRemovalFailure('failed', 'no backend');
    });
    await open();
    q('[data-act="remove"]').click();
    await flush();
    expect(q('.mui-se-hint').textContent).toBe('Could not remove the background.');
  });

  it('can still be cancelled while the model works', async () => {
    removal.remove = vi.fn(() => new Promise<Blob>(() => undefined));
    await open();
    q('[data-act="remove"]').click();
    await flush();
    expect(row().getAttribute('data-state')).toBe('working');
    editor!.element.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
    );
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('ignores a result that arrives after the editor was closed', async () => {
    let finish: (blob: Blob) => void = () => undefined;
    removal.remove = vi.fn(() => new Promise<Blob>((resolve) => (finish = resolve)));
    await open();
    q('[data-act="remove"]').click();
    await flush();
    editor!.destroy();
    finish(new Blob(['cut']));
    await flush();
    expect(deps.decode).toHaveBeenCalledTimes(1); // only the picked picture was ever decoded
  });

  it('rejects a cut-out that is not the size of the picture', async () => {
    decoded = [photo(), createPixelImage(10, 10)];
    await open();
    q('[data-act="remove"]').click();
    await flush();
    expect(row().getAttribute('data-state')).toBe('ready');
    expect(q('.mui-se-hint').textContent).toBe('Could not remove the background.');
  });
});
