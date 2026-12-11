import { useCallback, useEffect } from "react";
import { KeyCode } from "@/_lib/key-code";

export const useKeyDown = (
  callback: (e: KeyboardEvent) => void,
  keyCodes: KeyCode[],
) => {
  const onKeyDown = useCallback(
    (e: KeyboardEvent) => {
      const keyDown = keyCodes.some((keyCode) => e.key === keyCode);

      // Don't treat typing in a text field as a shortcut (e.g. piece names).
      if (isEditableTarget(e.target)) return;

      // Only intercept keydown events when no modifier keys are pressed to prevent issues like CTRL-V not working #369
      // Removing shiftKey because it is used for snapping when using the line tool
      if (keyDown && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        callback(e);
      }
    },
    [keyCodes, callback],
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
