/**
 * Keyboard helpers shared by global shortcuts, menus and dialogs.
 */

/**
 * True if a global single-key shortcut (H, V, C, arrows, ...) should be
 * ignored for an event with this target: the user is typing in a field,
 * navigating a menu, or working in a dialog.
 */
export function isShortcutBlockedTarget(target: EventTarget | null): boolean {
  if (typeof Element === "undefined" || !(target instanceof Element)) {
    return false;
  }
  const tag = target.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") {
    return true;
  }
  if ((target as HTMLElement).isContentEditable) {
    return true;
  }
  return (
    target.closest(
      '[role="menu"], [role="dialog"], [role="alertdialog"], [role="listbox"]',
    ) !== null
  );
}

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), iframe, [tabindex]:not([tabindex="-1"])';

/** Visible, focusable elements inside a container, in DOM order. */
export function getFocusableElements(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
    (el) => el.getClientRects().length > 0,
  );
}

/**
 * Index of the next item when moving through a list with the keyboard.
 * Wraps around. Returns -1 for an empty list.
 */
export function moveIndex(
  current: number,
  key: string,
  length: number,
): number {
  if (length <= 0) {
    return -1;
  }
  switch (key) {
    case "ArrowDown":
    case "ArrowRight":
      return current < 0 ? 0 : (current + 1) % length;
    case "ArrowUp":
    case "ArrowLeft":
      return current < 0 ? length - 1 : (current - 1 + length) % length;
    case "Home":
      return 0;
    case "End":
      return length - 1;
    default:
      return current;
  }
}
