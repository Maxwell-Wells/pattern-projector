import { useTranslations } from "next-intl";

export type NicheT = (
  key: string,
  values?: Record<string, string | number>,
) => string;

/** Translator for the "Niche" namespace with dynamic keys allowed. */
export function useNicheT(): NicheT {
  return useTranslations("Niche") as unknown as NicheT;
}
