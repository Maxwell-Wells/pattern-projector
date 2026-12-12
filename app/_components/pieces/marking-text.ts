import { useTranslations } from "next-intl";
import {
  Marking,
  MarkTool,
  MarkingSettings,
  suggestMethod,
} from "@/_lib/pieces";
import { PT_PER_CM } from "@/_lib/pieces";

export type MarkingT = (
  key: string,
  values?: Record<string, string | number>,
) => string;

/** Translator for the "Marking" namespace with dynamic keys allowed. */
export function useMarkingT(): MarkingT {
  return useTranslations("Marking") as unknown as MarkingT;
}

export function toolName(t: MarkingT, tool: MarkTool): string {
  return t(`tool.${tool}`);
}

/** Short description of one marking for the checklist. */
export function markingLabel(
  t: MarkingT,
  m: Marking,
  index: number,
  metric: boolean,
): string {
  let s = `${index + 1}. `;
  switch (m.type) {
    case "notch":
      s += t(`type.notch${m.count}`);
      break;
    case "dot":
      s += t(m.drill ? "type.drill" : "type.dot");
      break;
    case "pleat":
      s += t(m.kind === "tuck" ? "type.tuck" : "type.pleat");
      break;
    case "buttonhole": {
      const cm = m.length / PT_PER_CM;
      s += `${t("type.buttonhole")} ${
        metric ? `${(cm * 10).toFixed(0)} mm` : `${(cm / 2.54).toFixed(2)}"`
      }`;
      break;
    }
    case "text":
      s += `${t("type.text")} "${m.text}"`;
      break;
    default:
      s += t(`type.${m.type}`);
  }
  if (m.note) s += ` (${m.note})`;
  return s;
}

/** The marking method tip for a mark (MARK-04), or null when none applies. */
export function methodTip(
  t: MarkingT,
  m: Marking,
  settings: MarkingSettings,
): { method: string; tip: string; testFirst: boolean } | null {
  const advice = suggestMethod(settings.fabric, m.type, settings.notchStyle);
  if (!advice) return null;
  return {
    method: t(`method.${advice.method}`),
    tip: t(`tip.${advice.method}`),
    testFirst: advice.testFirst,
  };
}
