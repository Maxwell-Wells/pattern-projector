/**
 * Auto-nesting (LAY-04): bottom-left fill along the length of the fabric,
 * with compaction, run over several piece orders (a small greedy search) and
 * keeping the shortest result. Pure; pt.
 *
 * Constraints are hard: an item may only use the orientations it is given
 * (the caller derives them from grain, nap, fold and tolerance, D#13), keeps
 * the blade gap to every other piece (D#14), avoids flaws (FAB-02), stays on
 * the fabric, and is never scaled or warped (D#15).
 */
import { Pt } from "@/_lib/pieces/model";
import {
  Shape,
  collides,
  hitsCircle,
  insideCanvas,
  translateShape,
} from "./collision";
import { MatchPointRef, matchSnapDelta } from "./matching";
import { FabricProfile, FlawSeverity } from "./model";

export interface NestOrientation {
  key: string;
  flip180: boolean;
  mirrored: boolean;
  extraRotation: number;
  /** Shape with the instance at (0, 0). */
  shape: Shape;
  /** Fixed y (fold pieces on the fold, border-aligned pieces). */
  fixedY: number | null;
  /** Match points with the instance at (0, 0). */
  match: MatchPointRef[];
}

export interface NestItem {
  id: string;
  orientations: NestOrientation[];
  /** Hidden pieces may cover "hiddenOk" flaws. */
  hidden: boolean;
  area: number;
  garment: number;
}

export interface NestFlaw {
  x: number;
  y: number;
  radius: number;
  severity: FlawSeverity;
}

export interface NestInput {
  items: NestItem[];
  /** Already placed shapes that stay where they are (locked pieces). */
  obstacles: Shape[];
  /** Match points of obstacles (targets for matching). */
  obstacleMatch: MatchPointRef[];
  flaws: NestFlaw[];
  /** Canvas width (folded width on folded fabric). */
  width: number;
  /** Fabric length available; 0 = unlimited. */
  maxLength: number;
  gap: number;
  fabric: FabricProfile;
  /** Keep the pieces of one garment together (shade sorting, LAY-11). */
  groupByGarment?: boolean;
  /** Number of piece orders to try. */
  trials?: number;
  /** Stop trying new orders after this many ms. */
  timeBudgetMs?: number;
  seed?: number;
  now?: () => number;
}

export interface NestPlacement {
  x: number;
  y: number;
  orientation: NestOrientation;
}

export interface NestResult {
  placements: Record<string, NestPlacement>;
  unplaced: string[];
  usedLength: number;
  trialsRun: number;
}

interface Placed {
  shape: Shape;
}

function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 4294967296;
  };
}

function valid(
  shape: Shape,
  item: NestItem,
  placed: Placed[],
  input: NestInput,
): boolean {
  if (!insideCanvas(shape, input.maxLength, input.width)) return false;
  for (const f of input.flaws) {
    if (f.severity === "hiddenOk" && item.hidden) continue;
    if (hitsCircle(shape, f, f.radius)) return false;
  }
  for (const p of placed) {
    if (collides(shape, p.shape, input.gap)) return false;
  }
  return true;
}

function uniqSorted(v: number[]): number[] {
  const s = v.filter(Number.isFinite).sort((a, b) => a - b);
  const out: number[] = [];
  for (const x of s) {
    if (out.length === 0 || x - out[out.length - 1] > 0.01) out.push(x);
  }
  return out;
}

function placeOne(
  item: NestItem,
  placed: Placed[],
  matchRefs: MatchPointRef[],
  input: NestInput,
): NestPlacement | null {
  const { gap, width } = input;
  let best: { p: NestPlacement; right: number } | null = null;
  for (const o of item.orientations) {
    const b = o.shape.box;
    if (b.height > width + 0.01) continue;
    let ys: number[];
    if (o.fixedY !== null) {
      ys = [o.fixedY];
    } else {
      const c = [-b.y, width - b.y - b.height];
      for (const p of placed) {
        c.push(p.shape.box.y + p.shape.box.height + gap - b.y);
        c.push(p.shape.box.y - gap - b.y - b.height);
      }
      for (const f of input.flaws) {
        c.push(f.y + f.radius + gap - b.y);
        c.push(f.y - f.radius - gap - b.y - b.height);
      }
      ys = uniqSorted(c).filter(
        (y) => y + b.y >= -0.01 && y + b.y + b.height <= width + 0.01,
      );
    }
    const xc = [-b.x];
    for (const p of placed) {
      xc.push(p.shape.box.x + p.shape.box.width + gap - b.x);
      xc.push(p.shape.box.x - b.x);
    }
    for (const f of input.flaws) xc.push(f.x + f.radius + gap - b.x);
    const xs = uniqSorted(xc).filter((x) => x + b.x >= -0.01);

    let found: { x: number; y: number } | null = null;
    outer: for (const x of xs) {
      if (best && x + b.x + b.width >= best.right) break;
      for (const y of ys) {
        if (valid(translateShape(o.shape, x, y), item, placed, input)) {
          found = { x, y };
          break outer;
        }
      }
    }
    if (!found) continue;

    // Compaction: slide towards the start of the fabric, then towards y = 0.
    let { x, y } = found;
    const fixed = o.fixedY !== null;
    for (let pass = 0; pass < 2; pass++) {
      for (let step = 36; step >= 0.5; step /= 2) {
        while (
          x - step + b.x >= 0 &&
          valid(translateShape(o.shape, x - step, y), item, placed, input)
        ) {
          x -= step;
        }
        if (!fixed) {
          while (
            y - step + b.y >= 0 &&
            valid(translateShape(o.shape, x, y - step), item, placed, input)
          ) {
            y -= step;
          }
        }
      }
    }

    // Matching (LAY-05): move to the matching phase, then whole repeats on.
    if (o.match.length > 0) {
      const own = o.match.map((m) => ({
        ...m,
        at: { x: m.at.x + x, y: m.at.y + y },
      }));
      const d = matchSnapDelta(own, matchRefs, input.fabric);
      const dy = fixed ? 0 : d.y;
      const rv = input.fabric.repeatV;
      let ok = false;
      for (let k = 0; k <= 6 && !ok; k++) {
        const nx = x + d.x + k * (rv > 0 ? rv : 0);
        if (nx + b.x < -0.01) continue;
        if (valid(translateShape(o.shape, nx, y + dy), item, placed, input)) {
          x = nx;
          y = y + dy;
          ok = true;
        }
        if (rv <= 0) break;
      }
      if (!ok) continue;
    }

    const right = x + b.x + b.width;
    if (!best || right < best.right - 0.01) {
      best = { p: { x, y, orientation: o }, right };
    }
  }
  return best ? best.p : null;
}

function usedLengthOf(shapes: Shape[]): number {
  let m = 0;
  for (const s of shapes) m = Math.max(m, s.box.x + s.box.width);
  return m;
}

function runOrder(order: NestItem[], input: NestInput): NestResult {
  const placed: Placed[] = input.obstacles.map((shape) => ({ shape }));
  const matchRefs: MatchPointRef[] = [...input.obstacleMatch];
  const placements: Record<string, NestPlacement> = {};
  const unplaced: string[] = [];
  for (const item of order) {
    const p = placeOne(item, placed, matchRefs, input);
    if (!p) {
      unplaced.push(item.id);
      continue;
    }
    placements[item.id] = p;
    placed.push({ shape: translateShape(p.orientation.shape, p.x, p.y) });
    for (const m of p.orientation.match) {
      matchRefs.push({ ...m, at: { x: m.at.x + p.x, y: m.at.y + p.y } });
    }
  }
  return {
    placements,
    unplaced,
    usedLength: usedLengthOf(placed.map((p) => p.shape)),
    trialsRun: 1,
  };
}

function better(a: NestResult, b: NestResult | null): boolean {
  if (!b) return true;
  if (a.unplaced.length !== b.unplaced.length) {
    return a.unplaced.length < b.unplaced.length;
  }
  return a.usedLength < b.usedLength - 0.01;
}

/** Piece orders to try: deterministic heuristics first, then shuffles. */
export function nestOrders(
  items: NestItem[],
  count: number,
  seed: number,
  groupByGarment: boolean,
): NestItem[][] {
  const len = (i: NestItem) =>
    Math.min(...i.orientations.map((o) => o.shape.box.width));
  const hgt = (i: NestItem) =>
    Math.max(...i.orientations.map((o) => o.shape.box.height));
  // Fold and border pieces have the least freedom: place them first.
  const fixed = (i: NestItem) =>
    i.orientations.some((o) => o.fixedY !== null) ? 1 : 0;
  const keys: ((i: NestItem) => number)[] = [
    (i) => i.area,
    (i) => len(i),
    (i) => hgt(i),
    (i) => Math.max(len(i), hgt(i)),
  ];
  const sortBy = (k: (i: NestItem) => number) =>
    [...items].sort(
      (a, b) =>
        (groupByGarment ? a.garment - b.garment : 0) ||
        fixed(b) - fixed(a) ||
        k(b) - k(a),
    );
  const orders = keys.map(sortBy);
  const rand = rng(seed);
  const base = orders[0];
  while (orders.length < count) {
    // Perturb the area order: swap a few neighbours (keeps big pieces early).
    const o = [...base];
    const swaps = 1 + Math.floor(rand() * Math.max(1, o.length / 2));
    for (let s = 0; s < swaps; s++) {
      const i = Math.floor(rand() * o.length);
      const j = Math.min(o.length - 1, i + 1 + Math.floor(rand() * 3));
      if (groupByGarment && o[i].garment !== o[j].garment) continue;
      [o[i], o[j]] = [o[j], o[i]];
    }
    orders.push(o);
  }
  return orders.slice(0, Math.max(1, count));
}

export function nest(input: NestInput): NestResult {
  const now = input.now ?? (() => Date.now());
  const start = now();
  const trials = Math.max(1, input.trials ?? 8);
  const orders = nestOrders(
    input.items,
    trials,
    input.seed ?? 1,
    !!input.groupByGarment,
  );
  let best: NestResult | null = null;
  let run = 0;
  for (const order of orders) {
    const r = runOrder(order, input);
    run++;
    if (better(r, best)) best = r;
    if (
      input.timeBudgetMs !== undefined &&
      now() - start > input.timeBudgetMs
    ) {
      break;
    }
  }
  return { ...(best as NestResult), trialsRun: run };
}

/** Efficiency: piece area over the used fabric area (0–1). */
export function efficiency(
  pieceArea: number,
  usedLength: number,
  width: number,
): number {
  if (usedLength <= 0 || width <= 0) return 0;
  return Math.min(1, pieceArea / (usedLength * width));
}

export type { Pt };
