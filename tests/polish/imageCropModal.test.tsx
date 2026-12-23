// SPDX-FileCopyrightText: 2026 Judas Desloria
// SPDX-License-Identifier: MIT

import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/preact';
import { ImageCropModal } from '../../src/popup/ImageCropModal';

function renderModal() {
  const onApply = vi.fn();
  const view = render(
    <ImageCropModal imageSrc="data:image/heic;base64,AAAA" onCancel={vi.fn()} onApply={onApply} />,
  );
  const apply = view.getByText('Apply Background') as HTMLButtonElement;
  const img = view.container.querySelector<HTMLImageElement>('.crop-image')!;
  return { ...view, onApply, apply, img };
}

describe('popup/ImageCropModal with an unreadable image', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('explains the problem and disables Apply when the image fails to load', () => {
    const { apply, img, onApply, getByRole, queryByRole } = renderModal();
    expect(queryByRole('alert')).toBeNull();
    expect(apply.disabled).toBe(false);

    fireEvent.error(img);

    expect(getByRole('alert').textContent).toMatch(/JPG or PNG/);
    expect(apply.disabled).toBe(true);
    apply.click();
    expect(onApply).not.toHaveBeenCalled();
  });

  it('shows the same message instead of failing silently when drawing the image throws', () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      drawImage: () => {
        throw new DOMException('The image is in the broken state.', 'InvalidStateError');
      },
    } as unknown as CanvasRenderingContext2D as never);
    const { apply, onApply, getByRole } = renderModal();

    fireEvent.click(apply);

    expect(getByRole('alert').textContent).toMatch(/JPG or PNG/);
    expect(onApply).not.toHaveBeenCalled();
  });
});
