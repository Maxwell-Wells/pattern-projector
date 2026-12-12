/**
 * Grading (EDIT-09). Real grading: grade rules (x/y deltas per size step) on
 * cardinal points the user selects; the outline between points follows the
 * neighbouring rules. The proportional approximation scales a piece and is
 * NOT grading (D#6): it is labelled as an approximation everywhere.
 *
 * Coordinates are pattern pt, x to the right, y down.
 */
import { Piece, Pt, newId } from "../model";
import { dist } from "../geometry";
import {
  Result,
  add,
  chainLength,
  cleanPolygon,
  fail,
  insertVertex,
  lerp,
  mul,
  nearestBoundary,
  segIntersect,
} from "./chord";
import { snapshotOf, withSnapshot } from "./history";
import { mapMark } from "./ops";
import { Snapshot } from "./types";
import { boundaryMover, idwDisplacement } from "./warp";
import { duplicatePiece } from "../create";

export interface GradeRule {
  id: string;
  /** Cardinal point on (or inside) the piece. */
  at: Pt;
  /** Movement per size step, pt. Positive dx = right, positive dy = down. */
  dx: number;
  dy: number;
  label?: string;
}

const BOUNDARY_TOL = 2; // pt

export function selfIntersects(poly: Pt[]): boolean {
  const n = poly.length;
  for (let i = 0; i < n; i++) {
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      const x = segIntersect(
        poly[i],
        poly[(i + 1) % n],
        poly[j],
        poly[(j + 1) % n],
      );
      if (x && x.t > 1e-6 && x.t < 1 - 1e-6 && x.u > 1e-6 && x.u < 1 - 1e-6) {
        return true;
      }
    }
  }
  return false;
}

function idwControls(rules: GradeRule[], k: number) {
  return rules.map((r) => ({
    at: r.at,
    d: { x: r.dx * k, y: r.dy * k },
  }));
}

/** Grade a snapshot by `k` size steps (negative for smaller sizes). */
export function gradeSnapshot(
  snap: Snapshot,
  rules: GradeRule[],
  k: number,
): Result<{ snap: Snapshot; notes: string[] }> {
  if (rules.length === 0) return fail("noRules");
  if (!Number.isFinite(k)) return fail("badStep");
  const notes: string[] = [];
  let poly = snap.outline;
  const onEdge: { rule: GradeRule; pos: Pt }[] = [];
  for (const r of rules) {
    const q = nearestBoundary(poly, r.at);
    if (q.d <= BOUNDARY_TOL) {
      poly = insertVertex(poly, q).poly;
      onEdge.push({ rule: r, pos: q.pt });
    }
  }
  const controls = idwControls(rules, k);
  let disp: Pt[];
  if (onEdge.length === 0) {
    notes.push("noBoundaryRules");
    disp = poly.map((p) => idwDisplacement(p, controls));
  } else {
    // vertex index of each boundary rule
    const idx = onEdge.map((e) => {
      let best = 0;
      let bd = Infinity;
      poly.forEach((p, i) => {
        const d = dist(p, e.pos);
        if (d < bd) {
          bd = d;
          best = i;
        }
      });
      return best;
    });
    if (new Set(idx).size !== idx.length) return fail("rulesCoincide");
    const order = idx
      .map((vi, i) => ({
        vi,
        d: { x: onEdge[i].rule.dx * k, y: onEdge[i].rule.dy * k },
      }))
      .sort((a, b) => a.vi - b.vi);
    const n = poly.length;
    disp = new Array(n);
    for (let s = 0; s < order.length; s++) {
      const from = order[s];
      const to = order[(s + 1) % order.length];
      const span = (((to.vi - from.vi) % n) + n) % n || n;
      const chain: Pt[] = [];
      for (let q = 0; q <= span; q++) chain.push(poly[(from.vi + q) % n]);
      const total = chainLength(chain);
      let acc = 0;
      for (let q = 0; q < span; q++) {
        const t = total === 0 ? 0 : acc / total;
        disp[(from.vi + q) % n] = lerp(from.d, to.d, t);
        acc += dist(chain[q], chain[q + 1]);
      }
    }
  }
  const outline = poly.map((p, i) => add(p, disp[i]));
  const bMove = boundaryMover(poly, disp, 40);
  const mover = (p: Pt): Pt => {
    const q = nearestBoundary(poly, p);
    if (q.d <= BOUNDARY_TOL || onEdge.length === 0) return bMove(p);
    return add(p, idwDisplacement(p, controls));
  };
  const cleaned = cleanPolygon(outline);
  if (selfIntersects(cleaned)) notes.push("selfIntersects");
  let grainline = snap.grainline;
  if (grainline) {
    // The grainline keeps its direction and length; it only follows the piece.
    const mid = lerp(grainline[0], grainline[1], 0.5);
    const d = idwDisplacement(mid, controls);
    grainline = [add(grainline[0], d), add(grainline[1], d)];
  }
  return {
    ok: true,
    notes,
    snap: {
      outline: cleaned,
      holes: snap.holes.map((h) => h.map(mover)),
      grainline,
      foldLine: snap.foldLine
        ? [mover(snap.foldLine[0]), mover(snap.foldLine[1])]
        : null,
      marks: snap.marks.map((m) => mapMark(m, mover)),
    },
  };
}

/**
 * Proportional scaling about the middle of the piece. This is only an
 * approximation of a size change, not grading (D#6): shoulders, darts and
 * proportions do not scale like a body.
 */
export function proportionalSnapshot(
  snap: Snapshot,
  fx: number,
  fy: number,
): Result<{ snap: Snapshot; notes: string[] }> {
  if (!(fx > 0.2 && fx < 5 && fy > 0.2 && fy < 5)) return fail("badFactor");
  const xs = snap.outline.map((p) => p.x);
  const ys = snap.outline.map((p) => p.y);
  const c = {
    x: (Math.min(...xs) + Math.max(...xs)) / 2,
    y: (Math.min(...ys) + Math.max(...ys)) / 2,
  };
  const f = (p: Pt): Pt => ({
    x: c.x + (p.x - c.x) * fx,
    y: c.y + (p.y - c.y) * fy,
  });
  let grainline = snap.grainline;
  if (grainline) {
    const mid = f(lerp(grainline[0], grainline[1], 0.5));
    const half = mul(
      {
        x: grainline[1].x - grainline[0].x,
        y: grainline[1].y - grainline[0].y,
      },
      0.5,
    );
    grainline = [
      { x: mid.x - half.x, y: mid.y - half.y },
      { x: mid.x + half.x, y: mid.y + half.y },
    ];
  }
  return {
    ok: true,
    notes: [],
    snap: {
      outline: snap.outline.map(f),
      holes: snap.holes.map((h) => h.map(f)),
      grainline,
      foldLine: snap.foldLine
        ? [f(snap.foldLine[0]), f(snap.foldLine[1])]
        : null,
      marks: snap.marks.map((m) => mapMark(m, f)),
    },
  };
}

/** Build a new piece from a graded/blended/scaled snapshot. */
export function derivedPiece(
  base: Piece,
  pieces: Piece[],
  snap: Snapshot,
  info: {
    kind: "blend" | "grade" | "proportional";
    from: string[];
    note: string;
    name: string;
    size: string;
  },
  offset: Pt,
  fileName: string,
  now = Date.now(),
): Piece {
  const copy = duplicatePiece(base, pieces, offset, now);
  // A blended/graded piece is new geometry: it is not a seam-derived copy.
  const { alteration: _a, reviewFlags: _r, derived: _d, ...rest } = copy;
  void _a;
  void _r;
  void _d;
  const next = withSnapshot(
    {
      ...rest,
      id: newId(),
      source: {
        kind: "raster",
        fileName,
        method: "polygon",
        layoutSignature:
          base.source.kind === "raster" ? base.source.layoutSignature : "",
      },
      name: info.name,
      size: info.size,
      generated: { kind: info.kind, from: info.from, note: info.note },
    } as Piece,
    snap,
  );
  return next;
}

export function pieceSnapshot(p: Piece): Snapshot {
  return snapshotOf(p);
}
