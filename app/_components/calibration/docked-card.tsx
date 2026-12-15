import { ReactNode, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import {
  DOCK_POSITION_EVENT,
  DOCK_POSITION_KEY,
  DockPosition,
  otherDockPosition,
  parseDockPosition,
} from "@/_lib/docked-card-position";

function useDockPosition(): [DockPosition, (p: DockPosition) => void] {
  const [position, setPosition] = useState<DockPosition>("bottom");
  useEffect(() => {
    const read = () => {
      try {
        setPosition(parseDockPosition(localStorage.getItem(DOCK_POSITION_KEY)));
      } catch (e) {}
    };
    read();
    window.addEventListener(DOCK_POSITION_EVENT, read);
    return () => window.removeEventListener(DOCK_POSITION_EVENT, read);
  }, []);
  const set = (p: DockPosition) => {
    setPosition(p);
    try {
      localStorage.setItem(DOCK_POSITION_KEY, p);
    } catch (e) {}
    window.dispatchEvent(new Event(DOCK_POSITION_EVENT));
  };
  return [position, set];
}

/**
 * A non-modal card docked to the bottom (or, if she moves it, the top) of
 * the window, so a projected pattern stays visible. Used by the wizard,
 * verification and drift check.
 */
export default function DockedCard({
  title,
  children,
  actions,
  wide = false,
}: {
  title?: ReactNode;
  children?: ReactNode;
  actions?: ReactNode;
  wide?: boolean;
}) {
  const t = useTranslations("CalibrationTools");
  const [position, setPosition] = useDockPosition();
  const moveLabel = position === "bottom" ? t("moveCardUp") : t("moveCardDown");
  return (
    <div
      className={`fixed ${position === "top" ? "top-20" : "bottom-4"} left-1/2 -translate-x-1/2 z-[160] ${wide ? "w-[40rem]" : "w-[32rem]"} max-w-[95vw] max-h-[60vh] overflow-y-auto rounded-lg border-2 border-purple-600 bg-white dark:bg-black dark:text-white text-gray-900 shadow-xl p-4 text-sm`}
      role="dialog"
      aria-modal="false"
      data-dock={position}
    >
      <div className="flex items-start gap-2 mb-2">
        {title && <h3 className="font-semibold text-base flex-1">{title}</h3>}
        <button
          type="button"
          className="ml-auto shrink-0 text-xs underline whitespace-nowrap"
          onClick={() => setPosition(otherDockPosition(position))}
        >
          {position === "bottom" ? "↑" : "↓"} {moveLabel}
        </button>
      </div>
      {children}
      {actions && (
        <div className="flex flex-wrap gap-2 justify-end mt-3">{actions}</div>
      )}
    </div>
  );
}

export function NumberField({
  label,
  value,
  onChange,
  suffix,
  step = "any",
  id,
  className,
}: {
  label: ReactNode;
  value: number | string;
  onChange: (value: string) => void;
  suffix?: string;
  step?: string;
  id: string;
  className?: string;
}) {
  // Keep what the user typed (e.g. "1.") until the numeric value differs.
  const [draft, setDraft] = useState(String(value));
  useEffect(() => {
    setDraft((d) => (Number(d) === Number(value) ? d : String(value)));
  }, [value]);
  return (
    <label
      htmlFor={id}
      className={`flex items-center gap-2 ${className ?? ""}`}
    >
      <span className="min-w-fit">{label}</span>
      <input
        id={id}
        type="number"
        step={step}
        min="0"
        value={draft}
        onChange={(e) => {
          setDraft(e.target.value);
          onChange(e.target.value);
        }}
        className="w-24 p-1.5 bg-gray-50 border border-gray-300 text-gray-900 rounded-lg text-right dark:bg-black dark:border-gray-600 dark:text-white"
      />
      {suffix && <span>{suffix}</span>}
    </label>
  );
}
