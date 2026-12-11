"use client";

import { ReactNode, useEffect, useState } from "react";
import { SelectOption } from "@/_lib/interfaces/select-option";
import { parseLength, pxToUnitString } from "@/_lib/length-format";

export const inputClass =
  "h-9 px-2 bg-gray-50 border border-gray-300 text-gray-900 text-sm rounded-lg focus:ring-4 focus:outline-none focus:ring-blue-300 dark:bg-black dark:border-gray-600 dark:placeholder-gray-400 dark:text-white dark:focus:ring-blue-800";

export function MenuButton({
  children,
  onClick,
  disabled,
  active,
}: {
  children: ReactNode;
  onClick: () => void;
  disabled?: boolean;
  active?: boolean;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={`px-2.5 py-1.5 text-sm font-medium rounded-lg border-2 focus:ring-4 focus:outline-none focus:ring-purple-300 ${
        disabled
          ? "border-gray-300 text-gray-400 dark:border-gray-700 dark:text-gray-600 cursor-not-allowed"
          : active
            ? "border-purple-600 bg-purple-600 text-white"
            : "border-purple-600 text-purple-700 dark:text-purple-300 hover:bg-purple-600 hover:text-white"
      }`}
    >
      {children}
    </button>
  );
}

export function Section({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <section className="flex flex-col gap-2 w-full border-t border-gray-200 dark:border-gray-700 pt-2">
      <h2 className="font-semibold text-sm">{title}</h2>
      {children}
    </section>
  );
}

export function Row({ children }: { children: ReactNode }) {
  return <div className="flex flex-wrap items-center gap-2">{children}</div>;
}

export function Select({
  id,
  value,
  options,
  onChange,
  label,
}: {
  id: string;
  value: string;
  options: SelectOption[];
  onChange: (value: string) => void;
  label?: string;
}) {
  return (
    <label htmlFor={id} className="flex items-center gap-1 text-sm">
      {label}
      <select
        id={id}
        className={inputClass}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}

/**
 * Text input for a true-scale length in the calibration unit. Reports CSS
 * pixels, or null when empty/invalid.
 */
export function LengthInput({
  id,
  label,
  valuePx,
  onChange,
  unitOfMeasure,
  placeholder,
}: {
  id: string;
  label: string;
  valuePx: number | null;
  onChange: (px: number | null) => void;
  unitOfMeasure: string;
  placeholder?: string;
}) {
  const [text, setText] = useState(
    valuePx === null ? "" : pxToUnitString(valuePx, unitOfMeasure),
  );
  // Follow external changes (e.g. another file, another unit).
  useEffect(() => {
    const parsed = parseLength(text, unitOfMeasure);
    if (
      valuePx === null
        ? parsed !== null
        : parsed === null || Math.abs(parsed - valuePx) > 1e-6
    ) {
      setText(valuePx === null ? "" : pxToUnitString(valuePx, unitOfMeasure));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [valuePx, unitOfMeasure]);
  const invalid =
    text.trim() !== "" && parseLength(text, unitOfMeasure) === null;
  return (
    <label htmlFor={id} className="flex items-center gap-1 text-sm">
      {label}
      <input
        id={id}
        className={`${inputClass} w-20 ${invalid ? "!border-red-600" : ""}`}
        value={text}
        placeholder={placeholder}
        inputMode="decimal"
        onChange={(e) => {
          setText(e.target.value);
          const px = parseLength(e.target.value, unitOfMeasure);
          if (px === null || px >= 0) onChange(px);
        }}
      />
      <span>{unitOfMeasure.toLocaleLowerCase()}</span>
    </label>
  );
}
