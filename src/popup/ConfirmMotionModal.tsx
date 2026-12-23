// SPDX-FileCopyrightText: 2026 Judas Desloria
// SPDX-License-Identifier: MIT

import { useEffect, useRef } from 'preact/hooks';
import type { FunctionComponent } from 'preact';

export interface ConfirmMotionModalProps {
  /** Name of the switch being turned on, e.g. "Hover motion". */
  label: string;
  onConfirm: () => void;
  onCancel: () => void;
}

/**
 * Asks people whose system is set to reduce motion to confirm before motion is switched back on.
 * It has no animation of its own, and Escape cancels without closing the settings dialog behind it.
 */
export const ConfirmMotionModal: FunctionComponent<ConfirmMotionModalProps> = ({
  label,
  onConfirm,
  onCancel,
}) => {
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const cancelRef = useRef<HTMLButtonElement | null>(null);
  const confirmRef = useRef<HTMLButtonElement | null>(null);
  const cancelHandlerRef = useRef(onCancel);
  cancelHandlerRef.current = onCancel;

  useEffect(() => {
    const dialog = dialogRef.current;
    const rootNode = dialog?.getRootNode() as Document | ShadowRoot | undefined;
    const previouslyFocused = rootNode?.activeElement ?? null;
    cancelRef.current?.focus({ preventScroll: true });

    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        event.stopImmediatePropagation();
        cancelHandlerRef.current();
        return;
      }
      if (event.key !== 'Tab') return;
      // Two buttons only: Tab and Shift+Tab swap between them and never leave the dialog.
      event.preventDefault();
      event.stopPropagation();
      const active = (dialog?.getRootNode() as Document | ShadowRoot | undefined)?.activeElement;
      const next = active === cancelRef.current ? confirmRef.current : cancelRef.current;
      next?.focus({ preventScroll: true });
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      if (previouslyFocused instanceof HTMLElement && previouslyFocused.isConnected) {
        previouslyFocused.focus({ preventScroll: true });
      }
    };
  }, []);

  return (
    <div
      class="confirm-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <div
        ref={dialogRef}
        class="confirm-dialog"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-motion-title"
        aria-describedby="confirm-motion-desc"
      >
        <h2 id="confirm-motion-title" class="confirm-title">
          Turn on {label}?
        </h2>
        <p id="confirm-motion-desc" class="confirm-text">
          Your device is set to reduce motion, so this stays off by default. Turning it on adds
          movement that can cause dizziness or discomfort for some people. You can switch it off
          again at any time.
        </p>
        <div class="confirm-actions">
          <button ref={cancelRef} type="button" class="secondary-btn" onClick={onCancel}>
            Keep it off
          </button>
          <button ref={confirmRef} type="button" class="primary-btn" onClick={onConfirm}>
            Turn on
          </button>
        </div>
      </div>
    </div>
  );
};
