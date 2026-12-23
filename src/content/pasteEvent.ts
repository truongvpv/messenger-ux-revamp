// SPDX-FileCopyrightText: 2026 Judas Desloria
// SPDX-License-Identifier: MIT

type Win = Window & typeof globalThis;

export function createFileTransfer(win: Win, file: File): DataTransfer | null {
  const Ctor = (win as unknown as { DataTransfer?: typeof DataTransfer }).DataTransfer;
  if (!Ctor) return null;
  try {
    const transfer = new Ctor();
    transfer.items.add(file);
    return transfer;
  } catch {
    return null;
  }
}

export function createPasteEvent(win: Win, transfer: DataTransfer): Event {
  const Clip = (win as unknown as { ClipboardEvent?: typeof ClipboardEvent }).ClipboardEvent;
  if (Clip) {
    try {
      const event = new Clip('paste', { bubbles: true, cancelable: true, clipboardData: transfer });
      // Firefox ignores the option and hands back an empty clipboard, so look for the file in it
      if (event.clipboardData?.files.length) return event;
    } catch {
      // fall through to the plain event
    }
  }
  const event = new win.Event('paste', { bubbles: true, cancelable: true });
  Object.defineProperty(event, 'clipboardData', { value: transfer });
  return event;
}
