import { KeyboardEvent, RefObject, useEffect, useRef } from "react";
import { moveIndex } from "@/_lib/keyboard";

const ITEM_SELECTOR =
  '[role="menuitem"], [role="menuitemradio"], [role="menuitemcheckbox"]';

function getItems(menu: HTMLElement | null): HTMLElement[] {
  if (!menu) {
    return [];
  }
  return Array.from(menu.querySelectorAll<HTMLElement>(ITEM_SELECTOR)).filter(
    (el) => el.getAttribute("aria-disabled") !== "true",
  );
}

/**
 * Keyboard behaviour for a dropdown menu button (WAI-ARIA menu button
 * pattern): ArrowDown/ArrowUp on the button open the menu, arrows/Home/End
 * move between items, Escape closes and returns focus to the button, Tab
 * closes the menu.
 */
export function useMenuKeyboard({
  isOpen,
  setIsOpen,
  containerRef,
  menuRef,
}: {
  isOpen: boolean;
  setIsOpen: (open: boolean) => void;
  containerRef: RefObject<HTMLElement>;
  menuRef: RefObject<HTMLElement>;
}) {
  const focusOnOpen = useRef<"first" | "last" | "selected">("selected");

  function focusTrigger() {
    containerRef.current
      ?.querySelector<HTMLElement>('[aria-haspopup="menu"]')
      ?.focus();
  }

  useEffect(() => {
    if (!isOpen) {
      return;
    }
    const items = getItems(menuRef.current);
    if (items.length === 0) {
      return;
    }
    let target = items[0];
    if (focusOnOpen.current === "last") {
      target = items[items.length - 1];
    } else if (focusOnOpen.current === "selected") {
      target =
        items.find((el) => el.getAttribute("aria-checked") === "true") ??
        items[0];
    }
    focusOnOpen.current = "selected";
    // Wait for the menu to become visible before focusing.
    const id = requestAnimationFrame(() => target.focus());
    return () => cancelAnimationFrame(id);
  }, [isOpen, menuRef]);

  function onTriggerKeyDown(e: KeyboardEvent) {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      e.stopPropagation();
      focusOnOpen.current = e.key === "ArrowDown" ? "first" : "last";
      setIsOpen(true);
    } else if (e.key === "Escape" && isOpen) {
      e.stopPropagation();
      setIsOpen(false);
    }
  }

  function onMenuKeyDown(e: KeyboardEvent) {
    const items = getItems(menuRef.current);
    const current = items.indexOf(document.activeElement as HTMLElement);
    switch (e.key) {
      case "ArrowDown":
      case "ArrowUp":
      case "Home":
      case "End": {
        e.preventDefault();
        e.stopPropagation();
        const next = moveIndex(current, e.key, items.length);
        items[next]?.focus();
        break;
      }
      case "Escape":
        e.preventDefault();
        e.stopPropagation();
        setIsOpen(false);
        focusTrigger();
        break;
      case "Tab":
        setIsOpen(false);
        break;
      default:
        break;
    }
  }

  return { onTriggerKeyDown, onMenuKeyDown, focusTrigger };
}
