"use client";

import { ReactNode, useEffect, useState } from "react";

export const inputClass =
  "p-1.5 bg-gray-50 border border-gray-300 text-gray-900 text-sm rounded-md focus:ring-2 focus:outline-none focus:ring-blue-300 dark:bg-black dark:border-gray-600 dark:text-white w-full";
export const buttonClass =
  "px-2 py-1 text-sm rounded-md border border-gray-400 dark:border-gray-500 hover:bg-gray-200 dark:hover:bg-gray-700 disabled:opacity-40";
export const activeButtonClass =
  "!bg-purple-600 !text-white !border-purple-600";
export const helpClass = "text-xs text-gray-600 dark:text-gray-300";

export function Field({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <label className="flex flex-col gap-0.5 text-xs font-medium text-gray-600 dark:text-gray-300 w-full">
      {label}
      {children}
    </label>
  );
}

export function Check({
  label,
  checked,
  onChange,
  disabled,
}: {
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <label className="flex items-center gap-2 text-sm">
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
      />
      {label}
    </label>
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
    <section className="flex flex-col gap-2 border-t border-gray-300 dark:border-gray-700 pt-2">
      <h3 className="font-bold">{title}</h3>
      {children}
    </section>
  );
}

/** A number input that keeps what is being typed and commits valid values. */
export function NumField({
  label,
  value,
  onChange,
  min = 0,
  max,
  step = "any",
  allowZero = false,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  min?: number;
  max?: number;
  step?: number | "any";
  allowZero?: boolean;
}) {
  const [text, setText] = useState(String(round(value)));
  useEffect(() => {
    if (Number(text) !== value) setText(String(round(value)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  return (
    <Field label={label}>
      <input
        type="number"
        inputMode="decimal"
        className={inputClass}
        value={text}
        min={min}
        max={max}
        step={step}
        onChange={(e) => {
          setText(e.target.value);
          const v = parseFloat(e.target.value);
          if (
            Number.isFinite(v) &&
            (allowZero ? v >= min : v > min || (min === 0 && v > 0)) &&
            (max === undefined || v <= max)
          ) {
            onChange(v);
          }
        }}
        onBlur={() => setText(String(round(value)))}
      />
    </Field>
  );
}

function round(v: number): number {
  return Math.round(v * 1000) / 1000;
}
