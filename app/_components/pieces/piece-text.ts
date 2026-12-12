import { useTranslations } from "next-intl";
import {
  CutRequirement,
  Material,
  MirrorRule,
  Piece,
  cutCount,
  pieceCutTotals,
} from "@/_lib/pieces";

export type PiecesT = (
  key: string,
  values?: Record<string, string | number>,
) => string;

/** Translator for the "Pieces" namespace with dynamic keys allowed. */
export function usePiecesT(): PiecesT {
  return useTranslations("Pieces") as unknown as PiecesT;
}

export function materialName(
  t: PiecesT,
  cut: Pick<CutRequirement, "material" | "customMaterial">,
): string {
  if (cut.material === Material.Custom) {
    return cut.customMaterial?.trim() || t("material.custom");
  }
  return t(`material.${cut.material}`);
}

export function pieceTitle(t: PiecesT, piece: Piece): string {
  const name = piece.name.trim() || t("untitled");
  return piece.number ? `${piece.number}. ${name}` : name;
}

/** e.g. "Shell: Cut 2 / pair, on fold" */
export function cutText(
  t: PiecesT,
  cut: CutRequirement,
  onFold: boolean,
): string {
  let s = `${materialName(t, cut)}: ${t("cutN", { quantity: cut.quantity })}`;
  if (cut.quantity > 1)
    s += ` / ${cut.mirrorRule === MirrorRule.Pair ? t("pair") : t("identical")}`;
  if (onFold) s += `, ${t("onFold")}`;
  return s;
}

/** Lines of the large on-fabric label (DISP-05). */
export function labelLines(
  t: PiecesT,
  piece: Piece,
  mirrored: boolean,
): string[] {
  const lines = [pieceTitle(t, piece).toLocaleUpperCase()];
  if (piece.size.trim()) lines.push(t("sizeN", { size: piece.size.trim() }));
  if (piece.niche?.performer)
    lines.push(t("forPerformer", { name: piece.niche.performer }));
  for (const c of piece.cuts) {
    const done = cutCount(c);
    lines.push(
      cutText(t, c, piece.onFold) +
        (done > 0 ? ` (${done}/${c.quantity} ✓)` : ""),
    );
  }
  if (mirrored) lines.push(t("mirrored"));
  const { cut, total } = pieceCutTotals(piece);
  if (total > 0 && cut >= total) lines.push(t("allCut"));
  return lines;
}
