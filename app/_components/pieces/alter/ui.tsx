"use client";

import { ReactNode, useEffect, useState } from "react";
import { PT_PER_CM, PT_PER_INCH } from "@/_lib/pieces";

export const inputClass =
  "p-1.5 bg-gray-50 border border-gray-300 text-gray-900 text-sm rounded-md focus:ring-2 focus:outline-none focus:ring-blue-300 dark:bg-black dark:border-gray-600 dark:text-white w-full";
export const buttonClass =
  "px-2 py-1 text-sm rounded-md border border-gray-400 dark:border-gray-500 hover:bg-gray-200 dark:hover:bg-gray-700 disabled:opacity-40";
export const primaryClass =
  "px-2 py-1 text-sm rounded-md border border-purple-600 bg-purple-600 text-white hover:bg-purple-700 disabled:opacity-40";
export const activeClass = "!bg-purple-600 !text-white !border-purple-600";
export const hintClass = "text-xs text-gray-600 dark:text-gray-300";

export type Unit = "cm" | "in";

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

export function Section({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <section className="flex flex-col gap-1.5 border-t border-gray-300 dark:border-gray-700 pt-2">
      <h3 className="font-bold text-sm">{title}</h3>
      {children}
    </section>
  );
}

export function ptFrom(value: number, unit: Unit): number {
  return value * (unit === "cm" ? PT_PER_CM : PT_PER_INCH);
}
export function ptTo(pt: number, unit: Unit): number {
  return pt / (unit === "cm" ? PT_PER_CM : PT_PER_INCH);
}
export function cmFrom(value: number, unit: Unit): number {
  return unit === "cm" ? value : value * 2.54;
}
export function cmTo(cm: number, unit: Unit): number {
  return unit === "cm" ? cm : cm / 2.54;
}

export function fmt(n: number, digits = 2): string {
  if (!Number.isFinite(n)) return "-";
  const r = Math.round(n * 10 ** digits) / 10 ** digits;
  return String(Object.is(r, -0) ? 0 : r);
}

export function parseNumber(s: string): number {
  const v = parseFloat(s.replace(",", "."));
  return Number.isFinite(v) ? v : NaN;
}

/**
 * Numeric text input. `value` is the number in display units (or NaN for
 * empty); edits call onChange with the parsed number (NaN if not a number).
 */
export function NumberInput({
  value,
  onChange,
  label,
  placeholder,
  step = 0.1,
}: {
  value: number;
  onChange: (v: number) => void;
  label?: string;
  placeholder?: string;
  step?: number;
}) {
  const [text, setText] = useState(Number.isFinite(value) ? fmt(value, 3) : "");
  useEffect(() => {
    if (parseNumber(text) !== value && !(Number.isNaN(value) && text === "")) {
      setText(Number.isFinite(value) ? fmt(value, 3) : "");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  const input = (
    <input
      className={inputClass}
      inputMode="decimal"
      type="text"
      step={step}
      placeholder={placeholder}
      value={text}
      onChange={(e) => {
        setText(e.target.value);
        onChange(
          e.target.value.trim() === "" ? NaN : parseNumber(e.target.value),
        );
      }}
    />
  );
  return label ? <Field label={label}>{input}</Field> : input;
}
