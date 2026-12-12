/**
 * Yardage estimator (PRJ-02) and stash check (PRJ-03), both from a real
 * auto-nested layout. Pure; pt.
 */
import { Piece } from "@/_lib/pieces/model";
import { syncInstances } from "./instances";
import {
  FabricProfile,
  FoldType,
  LayoutSettings,
  MaterialLayout,
  PT_PER_MM,
  PieceLayoutOptions,
} from "./model";
import { autoNest, layoutStats, planContext } from "./plan";

export interface YardageEstimate {
  /** Fabric width the estimate is for, pt. */
  width: number;
  /** Length the layout uses, pt. */
  usedLength: number;
  /** Minimum to buy: layout + repeat allowance + pre-wash shrinkage, pt. */
  minimum: number;
  /** Recommended: minimum + buffer, rounded up to a buying increment, pt. */
  buy: number;
  efficiency: number;
  /** Pieces that did not fit across this width. */
  unplaced: string[];
}

export const BUY_INCREMENT_CM = 100 * PT_PER_MM; // 10 cm
export const BUY_INCREMENT_IN = 4.5 * 72; // 1/8 yard

/**
 * Minimum and recommended lengths from a used layout length.
 * - matching: add one vertical repeat (to line up the first piece).
 * - shrinkage measured but not compensated: the fabric will be pre-washed,
 *   so buy more to end up with enough.
 * - buffer: bufferPct (default 10 %), at least 10 cm / 4 in, rounded up.
 */
export function estimateLength(
  usedLength: number,
  fabric: Pick<
    FabricProfile,
    "repeatV" | "shrinkLength" | "compensateShrinkage"
  >,
  opts: { matching: boolean; unit: "cm" | "in"; bufferPct?: number },
): { minimum: number; buy: number } {
  let minimum = usedLength;
  if (opts.matching && fabric.repeatV > 0) minimum += fabric.repeatV;
  if (
    !fabric.compensateShrinkage &&
    fabric.shrinkLength > 0 &&
    fabric.shrinkLength < 50
  ) {
    minimum /= 1 - fabric.shrinkLength / 100;
  }
  const pct = opts.bufferPct ?? 10;
  const minExtra = opts.unit === "cm" ? 100 * PT_PER_MM : 4 * 72;
  const withBuffer = minimum + Math.max(minimum * (pct / 100), minExtra);
  const inc = opts.unit === "cm" ? BUY_INCREMENT_CM : BUY_INCREMENT_IN;
  const buy = Math.ceil(withBuffer / inc - 1e-9) * inc;
  return { minimum, buy };
}

interface NestArgs {
  pieces: Piece[];
  options: Record<string, PieceLayoutOptions>;
  fabric: FabricProfile;
  settings: LayoutSettings;
  layout: MaterialLayout;
  patternScale: number;
  trials?: number;
  timeBudgetMs?: number;
}

/** Nest the material on a fabric of the given width and estimate yardage. */
export function estimateForWidth(
  args: NestArgs & { width: number; unit: "cm" | "in"; matching: boolean },
): YardageEstimate {
  const fabric: FabricProfile = {
    ...args.fabric,
    width: args.width,
    length: 0,
  };
  const ctx = planContext(
    args.pieces,
    args.options,
    fabric,
    args.patternScale,
    args.settings,
  );
  const instances = syncInstances(args.layout, args.pieces, fabric).map(
    (i) => ({ ...i, placed: false, locked: false }),
  );
  const { instances: placed, result } = autoNest(ctx, instances, {
    mode: "all",
    trials: args.trials ?? 4,
    timeBudgetMs: args.timeBudgetMs,
    maxLength: 0,
  });
  const stats = layoutStats(ctx, placed);
  const { minimum, buy } = estimateLength(stats.usedLength, fabric, {
    matching: args.matching,
    unit: args.unit,
  });
  return {
    width: args.width,
    usedLength: stats.usedLength,
    minimum,
    buy,
    efficiency: stats.efficiency,
    unplaced: result.unplaced,
  };
}

export interface StashResult {
  fits: boolean;
  fold: FoldType;
  usedLength: number;
  /** Instance ids that did not fit. */
  unplaced: string[];
  /** Piece ids of the pieces that did not fit (the culprits). */
  culprits: string[];
  /** Whether the other fold mode would fit. */
  otherFoldFits: boolean | null;
}

/** PRJ-03: try to fit the material's pieces into a remnant. */
export function stashCheck(
  args: NestArgs & { width: number; length: number; fold: FoldType },
): StashResult {
  const run = (fold: FoldType) => {
    const fabric: FabricProfile = {
      ...args.fabric,
      width: args.width,
      length: args.length,
      fold,
    };
    const ctx = planContext(
      args.pieces,
      args.options,
      fabric,
      args.patternScale,
      args.settings,
    );
    const instances = syncInstances(args.layout, args.pieces, fabric).map(
      (i) => ({ ...i, placed: false, locked: false }),
    );
    const out = autoNest(ctx, instances, {
      mode: "all",
      trials: args.trials ?? 6,
      timeBudgetMs: args.timeBudgetMs,
    });
    const stats = layoutStats(ctx, out.instances);
    const unplacedSet = new Set(out.result.unplaced);
    const culprits = Array.from(
      new Set(
        out.instances
          .filter((i) => unplacedSet.has(i.id))
          .map((i) => i.pieceId),
      ),
    );
    return { out, stats, culprits };
  };
  const main = run(args.fold);
  let otherFoldFits: boolean | null = null;
  if (main.out.result.unplaced.length > 0) {
    const other = run(args.fold === "single" ? "lengthwise" : "single");
    otherFoldFits = other.out.result.unplaced.length === 0;
  }
  return {
    fits: main.out.result.unplaced.length === 0,
    fold: args.fold,
    usedLength: main.stats.usedLength,
    unplaced: main.out.result.unplaced,
    culprits: main.culprits,
    otherFoldFits,
  };
}
