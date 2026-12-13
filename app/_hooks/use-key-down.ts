import { useCallback, useEffect } from "react";
import { KeyCode } from "@/_lib/key-code";
import { isShortcutBlockedTarget } from "@/_lib/keyboard";

/**
 * Global keyboard shortcut.
 * @param enabled - optional extra check; the shortcut is ignored (and the
 * key keeps its default behaviour) when it returns false.
 */
export const useKeyDown = (
  callback: (e: KeyboardEvent) => void,
  /** KeyboardEvent.key values (KeyCode members or `shortcutKeys(id)`). */
  keyCodes: readonly (KeyCode | string)[],
  enabled?: (e: KeyboardEvent) => boolean,
) => {
  const onKeyDown = useCallback(
    (e: KeyboardEvent) => {
      const keyDown = keyCodes.some((keyCode) => e.key === keyCode);

      // Don't treat typing in a text field as a shortcut (e.g. piece names).
      if (isEditableTarget(e.target)) return;

      // Only intercept keydown events when no modifier keys are pressed to prevent issues like CTRL-V not working #369
      // Removing shiftKey because it is used for snapping when using the line tool
      // Shortcuts are also ignored while typing in a field, using a menu or a dialog.
      if (
        keyDown &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        !isShortcutBlockedTarget(e.target) &&
        (!enabled || enabled(e))
      ) {
        e.preventDefault();
        callback(e);
      }
    },
    [keyCodes, callback, enabled],
  );

  useEffect(() => {
    document.addEventListener("keydown", onKeyDown);

    return () => {
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [onKeyDown]);
};

export function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  if (
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement
  )
    return true;
  if (target instanceof HTMLInputElement) {
    return !["checkbox", "radio", "button", "range", "submit"].includes(
      target.type,
    );
  }
  return false;
}
