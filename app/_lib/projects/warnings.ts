/**
 * Contextual warnings for classic mistakes (LRN-02, D#23): specific, rare and
 * dismissible per piece. Pure. "Fold piece away from the fold guide" is not
 * implemented because the app has no fabric guides yet.
 */
import { Affine, isMirrored } from "@/_lib/pieces/geometry";
import { Nap, Piece, isMirroredCopy } from "@/_lib/pieces/model";
import { nextUncutCopy } from "@/_lib/pieces/cutting";
import { grainDeviation, pieceToTable } from "@/_lib/pieces/transform";

export type WarningCode = "unmirrored" | "grain" | "nap";

export interface PieceWarning {
  code: WarningCode;
  pieceId: string;
  params: Record<string, string | number>;
}

export interface WarningContext {
  global: Affine;
  patternScale: number;
  grainAxis: number;
  /** "single": pieces are cut one layer at a time, so pairs must be mirrored. */
  layers: "single" | "double";
  activeMaterial: string | null;
  /** Grain tolerance in degrees. */
  tolerance?: number;
}

export const WARNING_SETTINGS_KEY = "pieceWarningSettings";
export const WARNING_DISMISSED_PREFIX = "pieceWarningsDismissed:";

export function pieceWarnings(
  piece: Piece,
  ctx: WarningContext,
  dismissed: WarningCode[] = [],
): PieceWarning[] {
  const out: PieceWarning[] = [];
  const tol = ctx.tolerance ?? 2;

  if (ctx.layers === "single" && !piece.onFold) {
    const next = nextUncutCopy(piece, ctx.activeMaterial);
    const cut = next && piece.cuts.find((c) => c.id === next.cutId);
    if (next && cut && cut.mirrorRule === "pair" && cut.quantity >= 2) {
      const need = isMirroredCopy(cut, next.index);
      const have = isMirrored(
        pieceToTable(piece, ctx.global, ctx.patternScale),
      );
      if (need !== have) {
        out.push({
          code: "unmirrored",
          pieceId: piece.id,
          params: {
            copy: next.index + 1,
            quantity: cut.quantity,
            need: need ? "mirrored" : "asDrawn",
          },
        });
      }
    }
  }

  const dev = grainDeviation(
    piece,
    ctx.global,
    ctx.patternScale,
    ctx.grainAxis,
  );
  if (dev !== null) {
    if (piece.nap === Nap.OneWay && Math.abs(dev) > 90) {
      out.push({ code: "nap", pieceId: piece.id, params: {} });
    } else if (Math.abs(dev) > tol) {
      out.push({
        code: "grain",
        pieceId: piece.id,
        params: { degrees: Math.round(Math.abs(dev) * 10) / 10 },
      });
    }
  }
  return out.filter((w) => !dismissed.includes(w.code));
}

export type DismissedMap = Record<string, WarningCode[]>;

export function parseDismissed(json: string | null): DismissedMap {
  if (!json) return {};
  try {
    const r = JSON.parse(json);
    const out: DismissedMap = {};
    for (const k of Object.keys(r ?? {})) {
      if (Array.isArray(r[k]))
        out[k] = r[k].filter((c: unknown): c is WarningCode =>
          ["unmirrored", "grain", "nap"].includes(c as string),
        );
    }
    return out;
  } catch {
    return {};
  }
}

export function dismiss(
  map: DismissedMap,
  pieceId: string,
  code: WarningCode,
): DismissedMap {
  const cur = map[pieceId] ?? [];
  return cur.includes(code) ? map : { ...map, [pieceId]: [...cur, code] };
}
