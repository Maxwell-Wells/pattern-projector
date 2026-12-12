import { useTranslations } from "next-intl";
import { CM } from "@/_lib/unit";
import { Material, Piece } from "@/_lib/pieces";

export type LayoutT = (
  key: string,
  values?: Record<string, string | number>,
) => string;

/** Translator for the "Layout" namespace with dynamic keys allowed. */
export function useLayoutT(): LayoutT {
  return useTranslations("Layout") as unknown as LayoutT;
}

export type LenUnit = "cm" | "in";

export function lenUnit(unitOfMeasure: string): LenUnit {
  return unitOfMeasure === CM ? "cm" : "in";
}

const PER: Record<LenUnit, number> = { cm: 72 / 2.54, in: 72 };

export function toUnit(pt: number, u: LenUnit): number {
  return pt / PER[u];
}

export function fromUnit(v: number, u: LenUnit): number {
  return v * PER[u];
}

/** "152.4 cm" / "60 in" */
export function fmtLen(pt: number, u: LenUnit, digits = 1): string {
  const v = toUnit(pt, u);
  return `${Number(v.toFixed(digits))} ${u}`;
}

/** Buying length: metres (metric) or yards (imperial). */
export function fmtBuy(pt: number, u: LenUnit): string {
  if (u === "cm") return `${(toUnit(pt, "cm") / 100).toFixed(2)} m`;
  return `${(toUnit(pt, "in") / 36).toFixed(3).replace(/0+$/, "").replace(/\.$/, "")} yd`;
}

/** Material key → display name. */
export function materialLabel(
  pt: (k: string) => string,
  key: string,
): string {
  if (key.startsWith("custom:")) return key.slice(7) || pt("material.custom");
  return pt(`material.${key}`);
}

/** Material key → cut fields for new pieces. */
export function materialFromKey(key: string): {
  material: Material;
  customMaterial?: string;
} {
  if (key.startsWith("custom:")) {
    return { material: Material.Custom, customMaterial: key.slice(7) };
  }
  return { material: key as Material };
}

export function shortName(p: Piece): string {
  const name = p.name.trim() || "?";
  return p.number ? `${p.number}. ${name}` : name;
}

export const inputClass =
  "p-1 bg-gray-50 border border-gray-300 text-gray-900 text-sm rounded-md focus:ring-2 focus:outline-none focus:ring-blue-300 dark:bg-black dark:border-gray-600 dark:text-white w-full";
export const buttonClass =
  "px-2 py-1 text-sm rounded-md border border-gray-400 dark:border-gray-500 hover:bg-gray-200 dark:hover:bg-gray-700 disabled:opacity-40";
export const activeButtonClass = "!bg-purple-600 !text-white !border-purple-600";
export const labelClass =
  "flex flex-col gap-0.5 text-xs font-medium text-gray-600 dark:text-gray-300 w-full";
