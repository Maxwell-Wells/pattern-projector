import { createContext, useContext, useEffect, useId, useRef } from "react";
import { getFocusableElements } from "@/_lib/keyboard";

const ModalTitleIdContext = createContext<string>("modal-title");

/** The id ModalTitle should use, so aria-labelledby points at this modal. */
export function useModalTitleId() {
  return useContext(ModalTitleIdContext);
}

/**
 * Accessible modal dialog: moves focus into the dialog when it opens, keeps
 * Tab inside it, closes on Escape (when onClose is given) and returns focus
 * to the element that had it before.
 */
export default function Modal({
  open,
  children,
  className,
  onClose,
}: {
  open: boolean;
  children?: any;
  className?: string;
  /** Called when the user presses Escape. Omit if a choice is required. */
  onClose?: () => void;
}) {
  const titleId = `modal-title-${useId().replace(/:/g, "")}`;
  const panelRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });

  useEffect(() => {
    if (!open) {
      return;
    }
    const previous =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    const panel = panelRef.current;
    panel?.focus({ preventScroll: true });

    function handleKeyDown(e: KeyboardEvent) {
      if (!panel) {
        return;
      }
      if (e.key === "Escape") {
        if (onCloseRef.current) {
          e.preventDefault();
          e.stopPropagation();
          onCloseRef.current();
        }
        return;
      }
      if (e.key !== "Tab") {
        return;
      }
      const focusable = getFocusableElements(panel);
      if (focusable.length === 0) {
        e.preventDefault();
        panel.focus();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement;
      const inside = active instanceof Node && panel.contains(active);
      if (e.shiftKey && (active === first || active === panel || !inside)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (active === last || !inside)) {
        e.preventDefault();
        first.focus();
      }
    }

    // Capture phase so the dialog sees keys before the app's shortcuts.
    document.addEventListener("keydown", handleKeyDown, true);
    return () => {
      document.removeEventListener("keydown", handleKeyDown, true);
      if (previous && document.contains(previous)) {
        previous.focus({ preventScroll: true });
      }
    };
  }, [open]);

  const windowClass = open
    ? "opacity-100 translate-y-0 sm:scale-100"
    : "opacity-0 translate-y-4 sm:translate-y-0 sm:scale-95";
  const pageClass = open ? "opacity-100" : "opacity-0";
  return (
    <ModalTitleIdContext.Provider value={titleId}>
      <div
        className={`relative z-[200] ${open ? "" : "hidden"}`}
        aria-labelledby={titleId}
        role="dialog"
        aria-modal="true"
      >
        <div
          className={`fixed inset-0 bg-gray-500 bg-opacity-75 transition-opacity ${pageClass}`}
        />
        <div className="fixed inset-0 z-10 w-screen overflow-y-auto">
          <div className="flex min-h-full items-end justify-center p-4 text-center sm:items-center sm:p-0">
            <div
              ref={panelRef}
              tabIndex={-1}
              className={`relative transform overflow-hidden rounded-lg bg-white text-gray-900 text-left shadow-xl transition-all outline-none sm:my-8 sm:w-full ${className ?? "sm:max-w-lg"} ${windowClass}`}
            >
              {children}
            </div>
          </div>
        </div>
      </div>
    </ModalTitleIdContext.Provider>
  );
}
