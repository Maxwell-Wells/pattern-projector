/**
 * Glue between pieces, fabric and the nesting/validation engines: instance
 * geometry lookup, allowed orientations (grain, nap, fold, tolerance),
 * auto-nesting of a material layout and layout statistics. Pure.
 */
import { Piece } from "@/_lib/pieces/model";
import { translateShape } from "./collision";
import {
  InstanceGeometry,
  borderLineY,
  instanceArea,
  instanceGeometry,
  napLocked,
  optionsFor,
  snapToBorder,
  snapToFold,
} from "./instances";
import {
  MatchPointRef,
  hasRepeat,
  matchPointsOnCanvas,
  matchSnapDelta,
} from "./matching";
import {
  FabricProfile,
  LayoutInstance,
  LayoutSettings,
  MaterialLayout,
  PieceLayoutOptions,
  canvasWidth,
} from "./model";
import {
  NestFlaw,
  NestItem,
  NestOrientation,
  NestResult,
  efficiency,
  nest,
} from "./nest";

export interface PlanContext {
  pieces: Map<string, Piece>;
  options: Record<string, PieceLayoutOptions>;
  fabric: FabricProfile;
  patternScale: number;
  settings: LayoutSettings;
}

export function planContext(
  pieces: Piece[],
  options: Record<string, PieceLayoutOptions>,
  fabric: FabricProfile,
  patternScale: number,
  settings: LayoutSettings,
): PlanContext {
  return {
    pieces: new Map(pieces.map((p) => [p.id, p])),
    options,
    fabric,
    patternScale,
    settings,
  };
}

export function geometryOf(
  ctx: PlanContext,
  inst: LayoutInstance,
): InstanceGeometry | null {
  const piece = ctx.pieces.get(inst.pieceId);
  if (!piece || piece.outline.length < 3) return null;
  return instanceGeometry(
    piece,
    inst,
    optionsFor(ctx.options, piece.id),
    ctx.fabric,
    ctx.patternScale,
  );
}

export function matchRefsOf(
  ctx: PlanContext,
  inst: LayoutInstance,
  geom: InstanceGeometry,
): MatchPointRef[] {
  const opts = optionsFor(ctx.options, inst.pieceId);
  if (opts.matchPoints.length === 0) return [];
  return matchPointsOnCanvas(inst.id, opts.matchPoints, geom.matrices[0]);
}

/** Orientation variants auto-nesting may use for an instance. */
export function orientationVariants(
  ctx: PlanContext,
  inst: LayoutInstance,
): Pick<LayoutInstance, "flip180" | "mirrored" | "extraRotation">[] {
  const piece = ctx.pieces.get(inst.pieceId);
  if (!piece) return [];
  const opts = optionsFor(ctx.options, piece.id);
  const tol = Math.max(0, ctx.settings.grainTolerance);
  const flips = napLocked(piece, ctx.fabric, opts) ? [false] : [false, true];
  // A manual rotation beyond the tolerance is an explicit override: keep it.
  const rots =
    Math.abs(inst.extraRotation) > tol + 1e-9
      ? [inst.extraRotation]
      : tol > 0
        ? [0, tol, -tol]
        : [0];
  const out: Pick<LayoutInstance, "flip180" | "mirrored" | "extraRotation">[] =
    [];
  for (const flip180 of flips) {
    for (const extraRotation of rots) {
      out.push({ flip180, mirrored: inst.mirrored, extraRotation });
    }
  }
  return out;
}

export function nestItemFor(
  ctx: PlanContext,
  inst: LayoutInstance,
): NestItem | null {
  const piece = ctx.pieces.get(inst.pieceId);
  if (!piece) return null;
  const opts = optionsFor(ctx.options, piece.id);
  const orientations: NestOrientation[] = [];
  let area = 0;
  for (const v of orientationVariants(ctx, inst)) {
    let at: LayoutInstance = { ...inst, ...v, x: 0, y: 0 };
    let fixedY: number | null = null;
    if (piece.onFold && ctx.fabric.fold === "lengthwise") {
      const s = snapToFold(piece, at, opts, ctx.fabric, ctx.patternScale);
      if (s) {
        fixedY = s.y;
        at = { ...s, y: 0 };
      }
    }
    const geom = geometryOf(ctx, at);
    if (!geom) continue;
    if (
      fixedY === null &&
      opts.alignToBorder &&
      borderLineY(ctx.fabric) !== null
    ) {
      const s = snapToBorder(geom, at, ctx.fabric);
      if (s) fixedY = s.y;
    }
    area = instanceArea(geom);
    orientations.push({
      key: `${at.flip180 ? 1 : 0}${at.mirrored ? 1 : 0}${at.extraRotation}`,
      flip180: at.flip180,
      mirrored: at.mirrored,
      extraRotation: at.extraRotation,
      shape: geom.shape,
      fixedY,
      match: matchRefsOf(ctx, at, geom),
    });
  }
  if (orientations.length === 0) return null;
  return {
    id: inst.id,
    orientations,
    hidden: opts.hidden,
    area,
    garment: inst.garment,
  };
}

export function flawsOf(fabric: FabricProfile): NestFlaw[] {
  return fabric.flaws.map((f) => ({
    x: f.x,
    y: f.y,
    radius: f.radius,
    severity: f.severity,
  }));
}

export interface AutoNestOptions {
  /** "unplaced": keep placed pieces where they are; "all": re-nest unlocked ones. */
  mode: "all" | "unplaced";
  trials?: number;
  timeBudgetMs?: number;
  groupByGarment?: boolean;
  /** Override the fabric length (stash check); default: the fabric's length. */
  maxLength?: number;
  /** Override the canvas width (stash check / yardage per width). */
  width?: number;
}

export interface AutoNestOutcome {
  instances: LayoutInstance[];
  result: NestResult;
}

export function autoNest(
  ctx: PlanContext,
  instances: LayoutInstance[],
  options: AutoNestOptions,
): AutoNestOutcome {
  const moving = instances.filter(
    (i) => !i.locked && (options.mode === "all" || !i.placed),
  );
  const movingIds = new Set(moving.map((i) => i.id));
  const fixed = instances.filter((i) => i.placed && !movingIds.has(i.id));
  const obstacles = [];
  const obstacleMatch: MatchPointRef[] = [];
  for (const inst of fixed) {
    const g = geometryOf(ctx, inst);
    if (!g) continue;
    obstacles.push(g.shape);
    obstacleMatch.push(...matchRefsOf(ctx, inst, g));
  }
  const items = moving
    .map((i) => nestItemFor(ctx, i))
    .filter((x): x is NestItem => x !== null);
  const result = nest({
    items,
    obstacles,
    obstacleMatch,
    flaws: flawsOf(ctx.fabric),
    width: options.width ?? canvasWidth(ctx.fabric),
    maxLength: options.maxLength ?? ctx.fabric.length,
    gap: ctx.settings.gap,
    fabric: ctx.fabric,
    trials: options.trials,
    timeBudgetMs: options.timeBudgetMs,
    groupByGarment: options.groupByGarment,
  });
  const next = instances.map((inst) => {
    if (!movingIds.has(inst.id)) return inst;
    const p = result.placements[inst.id];
    if (!p) return { ...inst, placed: false };
    return {
      ...inst,
      placed: true,
      x: p.x,
      y: p.y,
      flip180: p.orientation.flip180,
      mirrored: p.orientation.mirrored,
      extraRotation: p.orientation.extraRotation,
    };
  });
  return { instances: next, result };
}

export interface LayoutStats {
  placed: number;
  total: number;
  usedLength: number;
  pieceArea: number;
  /** 0–1 */
  efficiency: number;
}

export function layoutStats(
  ctx: PlanContext,
  instances: LayoutInstance[],
): LayoutStats {
  let used = 0;
  let area = 0;
  let placed = 0;
  for (const inst of instances) {
    if (!inst.placed) continue;
    const g = geometryOf(ctx, inst);
    if (!g) continue;
    placed++;
    used = Math.max(used, g.shape.box.x + g.shape.box.width);
    area += instanceArea(g);
  }
  const w = canvasWidth(ctx.fabric);
  return {
    placed,
    total: instances.length,
    usedLength: used,
    pieceArea: area,
    efficiency: efficiency(area, used, w),
  };
}

/** Move an instance, keeping on-fold/border constraints (used by dragging). */
export function moveInstance(
  ctx: PlanContext,
  inst: LayoutInstance,
  x: number,
  y: number,
): LayoutInstance {
  const piece = ctx.pieces.get(inst.pieceId);
  let next: LayoutInstance = { ...inst, x, y, placed: true };
  if (!piece) return next;
  const opts = optionsFor(ctx.options, piece.id);
  if (piece.onFold && ctx.fabric.fold === "lengthwise") {
    const s = snapToFold(piece, next, opts, ctx.fabric, ctx.patternScale);
    if (s) next = s;
  } else if (opts.alignToBorder) {
    const g = geometryOf(ctx, next);
    const s = g && snapToBorder(g, next, ctx.fabric);
    if (s) next = s;
  }
  return next;
}

/** Translate a whole set of shapes (e.g. for section offsets). */
export { translateShape };

export function updateLayout(
  layout: MaterialLayout,
  instances: LayoutInstance[],
): MaterialLayout {
  return { ...layout, instances };
}

/**
 * LAY-05: move an instance by the smallest amount that puts its first match
 * point on the same phase of the repeat as the other placed pieces.
 */
export function snapToMatch(
  ctx: PlanContext,
  instances: LayoutInstance[],
  id: string,
): LayoutInstance[] {
  if (!hasRepeat(ctx.fabric)) return instances;
  const inst = instances.find((i) => i.id === id);
  if (!inst || !inst.placed) return instances;
  const g = geometryOf(ctx, inst);
  if (!g) return instances;
  const own = matchRefsOf(ctx, inst, g);
  if (own.length === 0) return instances;
  const others: MatchPointRef[] = [];
  for (const o of instances) {
    if (o.id === id || !o.placed) continue;
    const og = geometryOf(ctx, o);
    if (og) others.push(...matchRefsOf(ctx, o, og));
  }
  const d = matchSnapDelta(own, others, ctx.fabric);
  if (d.x === 0 && d.y === 0) return instances;
  return instances.map((i) =>
    i.id === id ? moveInstance(ctx, i, i.x + d.x, i.y + d.y) : i,
  );
}
