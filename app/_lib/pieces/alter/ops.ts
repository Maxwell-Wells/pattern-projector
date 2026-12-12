/**
 * Alteration operations on piece outlines (EDIT-02, EDIT-03). Every operation
 * is a pure function Snapshot → Snapshot. Markings, notches, darts and the
 * grainline are transformed with the geometry (D#9); the grainline stays
 * fixed by construction (the region that holds it does not move).
 */
import { Pt } from "../model";
import {
  Affine,
  IDENTITY,
  apply,
  area,
  compose,
  dist,
  invert,
  translation,
} from "../geometry";
import { newId } from "../model";
import {
  BoundaryPos,
  Result,
  add,
  arcBetween,
  assemble,
  chainBetween,
  chainLength,
  chainSide,
  cleanPolygon,
  cross,
  densify,
  dot,
  fail,
  insertVertex,
  lerp,
  mul,
  nearestBoundary,
  perimeter,
  perp,
  pickChord,
  sideOf,
  splitChains,
  sub,
  unit,
  walk,
} from "./chord";
import { AlterOp, Mark, Snapshot } from "./types";
import { boundaryMover } from "./warp";

export interface OpResult {
  snap: Snapshot;
  /** Plain-language warnings keys (for the UI). */
  notes: string[];
}

export type ApplyResult = Result<OpResult>;

// ---------------------------------------------------------------------------
// helpers
// ---------------------------------------------------------------------------

export function mapMark(m: Mark, f: (p: Pt) => Pt): Mark {
  switch (m.kind) {
    case "notch":
    case "point":
      return { ...m, at: f(m.at) };
    case "line":
      return { ...m, a: f(m.a), b: f(m.b) };
    case "dart":
    case "gap":
      return { ...m, apex: f(m.apex), a: f(m.a), b: f(m.b) };
    case "gather":
      return { ...m, a: f(m.a), b: f(m.b) };
  }
}

function rotAbout(h: Pt, rad: number): Affine {
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  return compose(
    translation(h.x, h.y),
    [c, s, -s, c, 0, 0],
    translation(-h.x, -h.y),
  );
}

function isIdentity(m: Affine): boolean {
  return m.every((v, i) => Math.abs(v - IDENTITY[i]) < 1e-12);
}

/** Apply a per-point mapper to everything that is not the outline. */
function mapExtras(snap: Snapshot, f: (p: Pt) => Pt) {
  return {
    holes: snap.holes.map((h) => h.map(f)),
    grainline: snap.grainline
      ? ([f(snap.grainline[0]), f(snap.grainline[1])] as [Pt, Pt])
      : null,
    foldLine: snap.foldLine
      ? ([f(snap.foldLine[0]), f(snap.foldLine[1])] as [Pt, Pt])
      : null,
    marks: snap.marks.map((m) => mapMark(m, f)),
  };
}

function finish(
  snap: Snapshot,
  outline: Pt[],
  f: (p: Pt) => Pt,
  notes: string[],
  marks?: Mark[],
): ApplyResult {
  const out = cleanPolygon(outline);
  if (out.length < 3 || area(out) < 1e-6) return fail("degenerate");
  const extras = mapExtras(snap, f);
  if (
    snap.grainline &&
    dist(f(snap.grainline[0]), snap.grainline[0]) > 1e-6 !==
      dist(f(snap.grainline[1]), snap.grainline[1]) > 1e-6
  ) {
    notes.push("grainCrossesCut");
  }
  return {
    ok: true,
    snap: { outline: out, ...extras, marks: marks ?? extras.marks },
    notes,
  };
}

/** Choose motions so the region holding the grainline does not move. */
function normalizeMotions(
  moved: Affine,
  grainRegion: 0 | 1 | null,
): [Affine, Affine] {
  if (grainRegion === 1) return [invert(moved), IDENTITY];
  return [IDENTITY, moved];
}

function grainMid(snap: Snapshot): Pt | null {
  const g = snap.grainline;
  return g ? lerp(g[0], g[1], 0.5) : null;
}

// ---------------------------------------------------------------------------
// slash and spread / overlap, pivot
// ---------------------------------------------------------------------------

function applySlash(
  snap: Snapshot,
  op: Extract<AlterOp, { type: "slash" }>,
): ApplyResult {
  const poly = snap.outline;
  const ch = pickChord(poly, op.s, op.h, 0);
  if (!ch.ok) return ch;
  const { e, f } = ch;
  const movedSign = sideOf(e.pt, f.pt, op.side);
  if (movedSign === 0) return fail("sideAmbiguous");
  const dir = unit(sub(f.pt, e.pt));
  const proj = (p: Pt) =>
    add(
      e.pt,
      mul(dir, Math.max(0, Math.min(dist(e.pt, f.pt), dot(sub(p, e.pt), dir)))),
    );
  const hinge = proj(op.h);
  const start = proj(op.s);
  const meas = proj(op.measure ?? start);
  const r = dist(hinge, meas);
  if (r < 1e-6) return fail("measureAtHinge");
  const g = Math.abs(op.amount);
  if (g > 2 * r) return fail("amountTooLarge");
  if (g === 0) return fail("zeroAmount");
  const theta0 = 2 * Math.asin(g / (2 * r));
  const nMoved = mul(unit(perp(sub(f.pt, e.pt))), movedSign);
  const sigma = dot(perp(sub(meas, hinge)), nMoved) >= 0 ? 1 : -1;
  const theta = sigma * theta0 * (op.amount > 0 ? 1 : -1);
  const M = rotAbout(hinge, theta);
  const gm = grainMid(snap);
  const grainRegion =
    gm === null ? null : sideOf(e.pt, f.pt, gm) === movedSign ? 1 : 0;
  const motions = normalizeMotions(M, grainRegion);
  const region = (p: Pt): 0 | 1 =>
    sideOf(e.pt, f.pt, p) === movedSign ? 1 : 0;
  const mover = (p: Pt) => apply(motions[region(p)], p);

  const { ef, fe } = splitChains(poly, e, f);
  const movedIsEf = chainSide(ef, e.pt, f.pt) === movedSign;
  const fixedChain = movedIsEf ? fe : ef;
  const movedChain = movedIsEf ? ef : fe;
  const farIsF = dist(start, f.pt) > dist(start, e.pt);
  const movedMapped = movedChain.map((p) => apply(motions[1], p));
  // The end of the cut beyond the hinge stays attached: pin it in place.
  const pinFirst = movedIsEf ? !farIsF : farIsF;
  const pinIdx = pinFirst ? 0 : movedMapped.length - 1;
  movedMapped[pinIdx] = apply(motions[0], movedChain[pinIdx]);
  const outline = assemble(
    fixedChain.map((p) => apply(motions[0], p)),
    movedMapped,
    op.trueDist ?? 0,
  );
  const notes: string[] = [];
  if (r > 0 && dist(hinge, e.pt) > 1e-3 && dist(hinge, f.pt) > 1e-3) {
    // Hinge inside the piece: material beyond it is not cut.
    const far = dist(start, f.pt) > dist(start, e.pt) ? f.pt : e.pt;
    const slip = dist(apply(motions[0], far), apply(motions[1], far));
    if (slip > g * 0.25) notes.push("hingeInside");
  }
  let marks: Mark[] | undefined;
  if (op.mark && op.amount > 0) {
    const a = apply(motions[0], start);
    const b = apply(motions[1], start);
    const base = snap.marks.map((m) => mapMark(m, mover));
    marks = [
      ...base,
      {
        id: newId(),
        kind: op.mark,
        apex: apply(motions[0], op.markApex ?? hinge),
        a,
        b,
      } as Mark,
    ];
  }
  return finish(snap, outline, mover, notes, marks);
}

// ---------------------------------------------------------------------------
// parallel spread (lengthen / shorten, broad / narrow back, ...)
// ---------------------------------------------------------------------------

function applyParallel(
  snap: Snapshot,
  op: Extract<AlterOp, { type: "parallel" }>,
): ApplyResult {
  const poly = snap.outline;
  const ch = pickChord(poly, op.a, op.b, 0.5);
  if (!ch.ok) return ch;
  const { e, f } = ch;
  const movedSign = sideOf(e.pt, f.pt, op.side);
  if (movedSign === 0) return fail("sideAmbiguous");
  if (op.amount === 0) return fail("zeroAmount");
  const n = mul(unit(perp(sub(f.pt, e.pt))), movedSign);
  const d = Math.abs(op.amount);
  const gm = grainMid(snap);
  const trueDist = op.trueDist ?? 0;

  if (op.amount > 0) {
    const M = translation(n.x * d, n.y * d);
    const grainRegion =
      gm === null ? null : sideOf(e.pt, f.pt, gm) === movedSign ? 1 : 0;
    const motions = normalizeMotions(M, grainRegion);
    const mover = (p: Pt) =>
      apply(motions[sideOf(e.pt, f.pt, p) === movedSign ? 1 : 0], p);
    const { ef, fe } = splitChains(poly, e, f);
    const movedIsEf = chainSide(ef, e.pt, f.pt) === movedSign;
    const outline = assemble(
      (movedIsEf ? fe : ef).map((p) => apply(motions[0], p)),
      (movedIsEf ? ef : fe).map((p) => apply(motions[1], p)),
      trueDist,
    );
    return finish(snap, outline, mover, []);
  }

  // Shorten: remove a band of width d beyond the line.
  const shift = mul(n, d);
  const a2 = add(op.a, shift);
  const b2 = add(op.b, shift);
  const mid = lerp(e.pt, f.pt, 0.5);
  const dd = sub(b2, a2);
  const ref = dot(sub(add(mid, shift), a2), dd) / dot(dd, dd);
  const ch2 = pickChord(poly, a2, b2, ref);
  if (!ch2.ok) return fail("bandOutsidePiece");
  const { e: e2, f: f2 } = ch2;
  const c1 = splitChains(poly, e, f);
  const fixedChain = chainSide(c1.ef, e.pt, f.pt) === movedSign ? c1.fe : c1.ef;
  const c2 = splitChains(poly, e2, f2);
  const movedChain =
    chainSide(c2.ef, e2.pt, f2.pt) === movedSign ? c2.ef : c2.fe;
  const back = translation(-n.x * d, -n.y * d);
  const M = back;
  const grainRegion =
    gm === null ? null : sideOf(e2.pt, f2.pt, gm) === movedSign ? 1 : 0;
  const motions = normalizeMotions(M, grainRegion);
  const mover = (p: Pt) => {
    if (sideOf(e2.pt, f2.pt, p) === movedSign) return apply(motions[1], p);
    if (sideOf(e.pt, f.pt, p) === movedSign) {
      // inside the removed band: slide onto the first line
      const q = sub(p, e.pt);
      const along = dot(q, unit(sub(f.pt, e.pt)));
      return apply(motions[0], add(e.pt, mul(unit(sub(f.pt, e.pt)), along)));
    }
    return apply(motions[0], p);
  };
  const outline = assemble(
    fixedChain.map((p) => apply(motions[0], p)),
    movedChain.map((p) => apply(motions[1], p)),
    trueDist,
  );
  return finish(snap, outline, mover, []);
}

// ---------------------------------------------------------------------------
// reshape along an edge (forward shoulder, sloped shoulder, muslin pinches)
// ---------------------------------------------------------------------------

export const REACH_PT = 40;

function applyReshape(
  snap: Snapshot,
  op: Extract<AlterOp, { type: "reshape" }>,
): ApplyResult {
  let poly = snap.outline;
  const pa0 = nearestBoundary(poly, op.a);
  const ins1 = insertVertex(poly, pa0);
  poly = ins1.poly;
  const pb0 = nearestBoundary(poly, op.b);
  const ins2 = insertVertex(poly, pb0);
  poly = ins2.poly;
  const pa = nearestBoundary(poly, op.a);
  const pb = nearestBoundary(poly, op.b);
  if (dist(pa.pt, pb.pt) < 1e-6) return fail("pointsCoincide");
  // Dense copy so the taper is smooth along curves and blends.
  const dense0 = poly;
  const seg = Math.max(1, Math.min(4, perimeter(poly) / 400));
  const dense = densify(dense0, seg);
  const pA = nearestBoundary(dense, pa.pt);
  const pB = nearestBoundary(dense, pb.pt);
  const n = dense.length;
  const idx = (p: BoundaryPos) => (p.t > 0.5 ? (p.edge + 1) % n : p.edge);
  let iA = idx(pA);
  let iB = idx(pB);
  const fwd = chainLength(
    chainBetween(dense, { ...pA, edge: iA, t: 0 }, { ...pB, edge: iB, t: 0 }),
  );
  const total = perimeter(dense);
  let aAmt = op.amountA;
  let bAmt = op.amountB;
  const useForward = op.longArc
    ? fwd < total / 2
      ? false
      : true
    : fwd <= total / 2;
  if (!useForward) {
    [iA, iB] = [iB, iA];
    [aAmt, bAmt] = [bAmt, aAmt];
  }
  // cumulative arc along dense polygon starting at iA going forward
  const cum: number[] = new Array(n).fill(0);
  let s = 0;
  for (let k = 0; k < n; k++) {
    const i = (iA + k) % n;
    cum[i] = s;
    s += dist(dense[i], dense[(i + 1) % n]);
  }
  const L = cum[iB];
  if (L < 1e-6) return fail("pointsCoincide");
  const chordA = dense[iA];
  const chordB = dense[iB];
  const centroid = {
    x: dense.reduce((q, p) => q + p.x, 0) / n,
    y: dense.reduce((q, p) => q + p.y, 0) / n,
  };
  let nrm = unit(perp(sub(chordB, chordA)));
  const midChord = lerp(chordA, chordB, 0.5);
  if (dot(nrm, sub(midChord, centroid)) < 0) nrm = mul(nrm, -1);
  const dirV = op.dir ? unit(op.dir) : nrm;
  const disp: Pt[] = new Array(n);
  for (let i = 0; i < n; i++) {
    let amt = 0;
    if (cum[i] <= L + 1e-9) {
      amt = aAmt + (bAmt - aAmt) * (cum[i] / L);
    } else if (op.blend > 0) {
      const dB = cum[i] - L;
      const dA = total - cum[i];
      if (dB <= dA) {
        if (dB < op.blend)
          amt = bAmt * 0.5 * (1 + Math.cos((Math.PI * dB) / op.blend));
      } else if (dA < op.blend) {
        amt = aAmt * 0.5 * (1 + Math.cos((Math.PI * dA) / op.blend));
      }
    }
    disp[i] = mul(dirV, amt);
  }
  const outline = dense.map((p, i) => add(p, disp[i]));
  const mover = boundaryMover(dense, disp, REACH_PT);
  return finish(snap, outline, mover, []);
}

// ---------------------------------------------------------------------------
// darts
// ---------------------------------------------------------------------------

function wrapAngle(a: number): number {
  while (a > Math.PI) a -= 2 * Math.PI;
  while (a <= -Math.PI) a += 2 * Math.PI;
  return a;
}

function vertexIndex(poly: Pt[], p: Pt): number {
  let best = 0;
  let bd = Infinity;
  poly.forEach((q, i) => {
    const d = dist(p, q);
    if (d < bd) {
      bd = d;
      best = i;
    }
  });
  return best;
}

function cyc(poly: Pt[], from: number, to: number): Pt[] {
  const n = poly.length;
  const out: Pt[] = [];
  let i = from;
  for (let k = 0; k <= n; k++) {
    out.push(poly[i]);
    if (i === to) break;
    i = (i + 1) % n;
  }
  return out;
}

function findDart(snap: Snapshot, id: string) {
  return snap.marks.find(
    (m): m is Extract<Mark, { kind: "dart" | "gap" }> =>
      m.id === id && (m.kind === "dart" || m.kind === "gap"),
  );
}

function applyDartMove(
  snap: Snapshot,
  op: Extract<AlterOp, { type: "dartMove" }>,
): ApplyResult {
  const dart = findDart(snap, op.dartId);
  if (!dart) return fail("dartMissing");
  let poly = snap.outline;
  for (const p of [dart.a, dart.b, op.to]) {
    poly = insertVertex(poly, nearestBoundary(poly, p)).poly;
  }
  const ia = vertexIndex(poly, nearestBoundary(poly, dart.a).pt);
  const ib = vertexIndex(poly, nearestBoundary(poly, dart.b).pt);
  const iN = vertexIndex(poly, nearestBoundary(poly, op.to).pt);
  if (ia === ib) return fail("dartTooSmall");
  const P = dart.apex;
  const aToB = chainLength(cyc(poly, ia, ib));
  const bToA = chainLength(cyc(poly, ib, ia));
  const [i1, i2] = aToB <= bToA ? [ia, ib] : [ib, ia];
  const mouth = cyc(poly, i1, i2);
  if (
    mouth.some(
      (_, k) => (i1 + k) % poly.length === iN && iN !== i1 && iN !== i2,
    )
  ) {
    return fail("targetInDart");
  }
  if (iN === i1 || iN === i2) return fail("targetInDart");
  const X = cyc(poly, i2, iN); // m2 .. N
  const Y = cyc(poly, iN, i1); // N .. m1
  const m1 = poly[i1];
  const m2 = poly[i2];
  const v1 = sub(m1, P);
  const v2 = sub(m2, P);
  if (len2(v1) < 1e-9 || len2(v2) < 1e-9) return fail("dartTooSmall");
  const theta = Math.atan2(cross(v1, v2), dot(v1, v2));
  const legDiff = Math.abs(dist(m1, P) - dist(m2, P));
  const notes: string[] = [];
  if (legDiff > 0.02 * Math.max(dist(m1, P), dist(m2, P)) + 0.5) {
    notes.push("dartLegsUnequal");
  }
  // angular sector of chain Y around P
  const phiN = Math.atan2(poly[iN].y - P.y, poly[iN].x - P.x);
  let delta = 0;
  for (let k = 1; k < Y.length; k++) {
    const a0 = Math.atan2(Y[k - 1].y - P.y, Y[k - 1].x - P.x);
    const a1 = Math.atan2(Y[k].y - P.y, Y[k].x - P.x);
    delta += wrapAngle(a1 - a0);
  }
  const sgn = delta >= 0 ? 1 : -1;
  const inY = (q: Pt): boolean => {
    const phi = Math.atan2(q.y - P.y, q.x - P.x);
    let t = (wrapAngle(phi - phiN) * sgn + 2 * Math.PI) % (2 * Math.PI);
    if (t > 2 * Math.PI) t -= 2 * Math.PI;
    return t <= Math.abs(delta) + 1e-9;
  };
  const gm = grainMid(snap);
  let yMoves: boolean;
  if (gm) yMoves = !inY(gm);
  else yMoves = chainLength(Y) <= chainLength(X);
  const m0: Affine = yMoves ? IDENTITY : rotAbout(P, -theta); // X region
  const mY: Affine = yMoves ? rotAbout(P, theta) : IDENTITY;
  const mover = (q: Pt) => apply(inY(q) ? mY : m0, q);
  const outline = [
    ...X.map((p) => apply(m0, p)),
    ...Y.map((p) => apply(mY, p)),
  ];
  const N = poly[iN];
  const newA = apply(m0, N);
  const newB = apply(mY, N);
  const marks: Mark[] = snap.marks
    .filter((m) => m.id !== dart.id)
    .map((m) => mapMark(m, mover));
  marks.push({
    id: newId(),
    kind: op.keep,
    apex: P,
    a: newA,
    b: newB,
    label: dart.label,
  } as Mark);
  return finish(snap, outline, mover, notes, marks);
}

function len2(a: Pt): number {
  return a.x * a.x + a.y * a.y;
}

function applyDartToGathers(
  snap: Snapshot,
  op: Extract<AlterOp, { type: "dartToGathers" }>,
): ApplyResult {
  const dart = findDart(snap, op.dartId);
  if (!dart) return fail("dartMissing");
  const poly = snap.outline;
  const pa = nearestBoundary(poly, dart.a);
  const pb = nearestBoundary(poly, dart.b);
  const ab = arcBetween(poly, pa, pb);
  const ba = arcBetween(poly, pb, pa);
  const [p1, p2] = ab <= ba ? [pa, pb] : [pb, pa];
  const u = walk(poly, p1, -op.margin);
  const v = walk(poly, p2, op.margin);
  const length = arcBetween(poly, u, v);
  const intake = dist(dart.a, dart.b);
  const target = length - intake;
  if (target <= 0) return fail("marginTooSmall");
  const marks = snap.marks.filter((m) => m.id !== dart.id);
  marks.push({
    id: newId(),
    kind: "gather",
    a: u.pt,
    b: v.pt,
    length,
    target,
    label: dart.label,
  });
  return { ok: true, snap: { ...snap, marks }, notes: [] };
}

// ---------------------------------------------------------------------------
// marks
// ---------------------------------------------------------------------------

/** Snap a point to the outline (for notches). */
export function snapToOutline(outline: Pt[], p: Pt): Pt {
  return nearestBoundary(outline, p).pt;
}

// ---------------------------------------------------------------------------
// public
// ---------------------------------------------------------------------------

export function applyOp(snap: Snapshot, op: AlterOp): ApplyResult {
  try {
    return applyOpUnsafe(snap, op);
  } catch {
    return fail("invalidOperation");
  }
}

function applyOpUnsafe(snap: Snapshot, op: AlterOp): ApplyResult {
  switch (op.type) {
    case "slash":
      return applySlash(snap, op);
    case "parallel":
      return applyParallel(snap, op);
    case "reshape":
      return applyReshape(snap, op);
    case "dartMove":
      return applyDartMove(snap, op);
    case "dartToGathers":
      return applyDartToGathers(snap, op);
    case "addMark":
      return {
        ok: true,
        snap: { ...snap, marks: [...snap.marks, op.mark] },
        notes: [],
      };
    case "removeMark":
      return {
        ok: true,
        snap: { ...snap, marks: snap.marks.filter((m) => m.id !== op.markId) },
        notes: [],
      };
    case "moveMark":
      return {
        ok: true,
        snap: {
          ...snap,
          marks: snap.marks.map((m) =>
            m.id === op.markId && (m.kind === "notch" || m.kind === "point")
              ? { ...m, at: op.to }
              : m,
          ),
        },
        notes: [],
      };
    case "compound": {
      let cur = snap;
      const notes: string[] = [];
      for (const step of op.steps) {
        const r = applyOp(cur, step);
        if (!r.ok) return r;
        cur = r.snap;
        notes.push(...r.notes);
      }
      return { ok: true, snap: cur, notes };
    }
  }
}

/** Re-apply the first `cursor` operations to the base. Stops at the first failure. */
export function replay(
  base: Snapshot,
  ops: AlterOp[],
  cursor: number,
): { snap: Snapshot; applied: number } {
  let snap = base;
  let applied = 0;
  for (let i = 0; i < Math.min(cursor, ops.length); i++) {
    const r = applyOp(snap, ops[i]);
    if (!r.ok) break;
    snap = r.snap;
    applied++;
  }
  return { snap, applied };
}

export function sameOutline(a: Pt[], b: Pt[], eps = 1e-6): boolean {
  if (a.length !== b.length) return false;
  return a.every((p, i) => dist(p, b[i]) <= eps);
}
