export interface ShortcutEvent {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
}

/**
 * Maps a keydown to an undo/redo command.
 * Undo: Ctrl+Z / Cmd+Z. Redo: Ctrl+Shift+Z / Cmd+Shift+Z / Ctrl+Y.
 */
export function getHistoryShortcut(e: ShortcutEvent): "undo" | "redo" | null {
  if (e.altKey || !(e.ctrlKey || e.metaKey)) {
    return null;
  }
  const key = e.key.toLowerCase();
  if (key === "z") {
    return e.shiftKey ? "redo" : "undo";
  }
  if (key === "y" && e.ctrlKey && !e.shiftKey) {
    return "redo";
  }
  return null;
}

/** Text fields keep their own native undo. */
export function isTextInput(target: EventTarget | null): boolean {
  if (typeof HTMLElement === "undefined" || !(target instanceof HTMLElement)) {
    return false;
  }
  return (
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement ||
    target.isContentEditable
  );
}
