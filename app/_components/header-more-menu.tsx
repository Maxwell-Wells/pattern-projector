import {
  createContext,
  KeyboardEvent,
  ReactNode,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { IconButton } from "@/_components/buttons/icon-button";
import Tooltip from "@/_components/tooltip/tooltip";
import { visible } from "@/_components/theme/css-functions";
import useOnClickOutside from "@/_hooks/use-on-click-outside";
import MoreVertIcon from "@/_icons/more-vert-icon";

const CloseContext = createContext<() => void>(() => {});

/**
 * "More" button in the header: a disclosure panel holding the less used
 * header tools, so the header fits on narrow (≥ 1024 px) screens.
 *
 * It is a disclosure (button + group), not an ARIA menu, because some items
 * are themselves menu buttons with their own dropdowns. Tab moves through
 * the items; Escape closes the panel and returns focus to the button.
 */
export default function HeaderMoreMenu({
  label,
  children,
  indicator = false,
}: {
  label: string;
  children: ReactNode;
  /** Shows a dot on the button when a tool inside is switched on. */
  indicator?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const panelId = `more-${useId().replace(/:/g, "")}`;
  useOnClickOutside(containerRef, () => setOpen(false));

  useEffect(() => {
    if (!open) {
      return;
    }
    const id = requestAnimationFrame(() => {
      panelRef.current
        ?.querySelector<HTMLElement>("button:not([disabled]), a[href]")
        ?.focus();
    });
    return () => cancelAnimationFrame(id);
  }, [open]);

  function close() {
    setOpen(false);
  }

  function onKeyDown(e: KeyboardEvent) {
    // Nested dropdowns stop propagation of their own Escape.
    if (e.key === "Escape" && open) {
      e.preventDefault();
      e.stopPropagation();
      // Close an open nested popup first.
      const nested = panelRef.current?.querySelector<HTMLElement>(
        '[aria-expanded="true"]',
      );
      if (nested) {
        nested.click();
        nested.focus();
        return;
      }
      setOpen(false);
      containerRef.current
        ?.querySelector<HTMLElement>(`[aria-controls="${panelId}"]`)
        ?.focus();
    }
  }

  return (
    <div
      className="relative"
      ref={containerRef}
      onKeyDown={onKeyDown}
      data-more-open={open}
    >
      <Tooltip description={label} disabled={open}>
        <IconButton
          onClick={() => setOpen(!open)}
          ariaLabel={label}
          aria-expanded={open}
          aria-controls={panelId}
          active={open}
        >
          <MoreVertIcon ariaLabel="" />
        </IconButton>
      </Tooltip>
      {indicator && !open ? (
        <span
          aria-hidden="true"
          className="absolute top-1 right-1 w-2.5 h-2.5 rounded-full bg-purple-600 pointer-events-none"
        />
      ) : null}
      <div
        ref={panelRef}
        id={panelId}
        role="group"
        aria-label={label}
        className={`${visible(open)} absolute left-0 top-full mt-2 z-30 w-[34rem] max-w-[calc(100vw-1rem)] grid grid-cols-2 gap-x-2 gap-y-1 p-2 bg-white dark:bg-gray-800 dark:text-white rounded-md shadow-lg border dark:border-gray-700`}
      >
        <CloseContext.Provider value={close}>{children}</CloseContext.Provider>
      </div>
    </div>
  );
}

/**
 * One row of the "More" panel: the tool's own button (or dropdown) and a
 * visible text label. Clicking the label activates the button. With
 * `closes`, using the button closes the panel (for tools that open a dialog).
 */
export function MoreItem({
  label,
  children,
  closes = false,
  className = "",
}: {
  label: string;
  children: ReactNode;
  closes?: boolean;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const close = useContext(CloseContext);
  return (
    <div
      ref={ref}
      className={`relative hover:z-40 focus-within:z-40 flex items-center gap-2 rounded-md pr-2 hover:bg-gray-100 dark:hover:bg-gray-700 ${className}`}
      onClick={(e) => {
        if (closes && (e.target as HTMLElement).closest("button, a")) {
          close();
        }
      }}
    >
      {children}
      <span
        aria-hidden="true"
        className="flex-1 text-sm cursor-pointer select-none py-2"
        onClick={() =>
          ref.current?.querySelector<HTMLElement>("button, a[href]")?.click()
        }
      >
        {label}
      </span>
    </div>
  );
}
