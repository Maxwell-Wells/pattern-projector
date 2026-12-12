/**
 * Derived pieces (EDIT-07), simple design changes (EDIT-08) and tailoring
 * canvases (NICHE-05). Pure.
 *
 * A derived piece is a new vector piece (source kind "vector", true pt)
 * linked to its source by `derived.sourceId`. Its geometry is computed from
 * the source's seam line (net). `derived.sourceSig` records the source's
 * geometry; when it changes, the derived piece is flagged and can be
 * re-derived on request (D#11). Derived pieces never change their source.
 */
import {
  Material,
  MirrorRule,
  Piece,
  Pt,
  PtLine,
  newCutRequirement,
  newId,
} from "./model";
import { area, bounds, centroid, linePolygonIntersections } from "./geometry";
import {
  add,
  cleanPolyline,
  clipHalfPlane,
  detectCorners,
  dot,
  len,
  mul,
  offsetOutline,
  offsetPolyline,
  orientationOf,
  outwardNormal,
  pointAtLength,
  polylineLength,
  slicePolyline,
  NOISE,
  removeSpikes,
  splitByPath,
  splitEdges,
  sub,
  unit,
} from "./offset";
import {
  EdgeSpec,
  SeamDefaults,
  SeamSpec,
  defaultEdgeSpec,
  increasing,
  newSeamSpec,
  seamGeometry,
} from "./seam";
import { nextPieceNumber } from "./create";
import { scalesWithPattern } from "./transform";

export type DerivedKind =
  | "lining"
  | "facing"
  | "interfacing"
  | "canvas"
  | "chestPiece"
  | "patchPocket"
  | "pocketBag";

export const DERIVED_KINDS: DerivedKind[] = [
  "lining",
  "facing",
  "interfacing",
  "canvas",
  "chestPiece",
  "patchPocket",
  "pocketBag",
];

export type DerivedParams = Record<
  string,
  number | boolean | string | number[]
>;

export interface DerivedSpec {
  sourceId: string;
  kind: DerivedKind;
  params: DerivedParams;
  /** Source geometry signature when derived (see `sourceSignature`). */
  sourceSig: string;
}

/** An internal line on a piece, piece-local. */
export interface DesignMark {
  id: string;
  kind: "line" | "roll";
  pts: Pt[];
  closed: boolean;
  label: string;
  /** Roll line: project pad-stitching guide rows. */
  padStitch?: boolean;
  /** Roll line: spacing of the guide rows, true pt. */
  spacing?: number;
  /** Id of the piece this mark belongs with (e.g. the pocket). */
  linkId?: string;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** piece-local pt → true pt factor. */
export function sizeScaleOf(piece: Piece, patternScale: number): number {
  return scalesWithPattern(piece) && patternScale > 0 ? patternScale : 1;
}

function hash(s: string): string {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

/** Signature of everything about a source that a derived piece depends on. */
export function sourceSignature(source: Piece, patternScale: number): string {
  const r = (v: number) => Math.round(v * 100) / 100;
  return hash(
    JSON.stringify([
      source.outline.map((p) => [r(p.x), r(p.y)]),
      source.seam ?? null,
      r(sizeScaleOf(source, patternScale)),
    ]),
  );
}

export type DerivedStatus = "ok" | "stale" | "orphan";

export function derivedStatus(
  piece: Piece,
  pieces: Piece[],
  patternScale: number,
): DerivedStatus {
  const d = piece.derived;
  if (!d) return "ok";
  const src = pieces.find((p) => p.id === d.sourceId);
  if (!src) return "orphan";
  if (d.kind === "patchPocket") return "ok";
  return sourceSignature(src, patternScale) === d.sourceSig ? "ok" : "stale";
}

const scalePts = (pts: Pt[], k: number) =>
  pts.map((p) => ({ x: p.x * k, y: p.y * k }));

function distToPolyline(p: Pt, pl: Pt[]): number {
  let best = Infinity;
  for (let i = 0; i + 1 < pl.length; i++) {
    const a = pl[i];
    const b = pl[i + 1];
    const ab = sub(b, a);
    const l2 = dot(ab, ab);
    const t = l2 ? Math.max(0, Math.min(1, dot(sub(p, a), ab) / l2)) : 0;
    const q = add(a, mul(ab, t));
    best = Math.min(best, Math.hypot(p.x - q.x, p.y - q.y));
  }
  return best;
}

/** The source's seam line in true pt, with its edges and edge specs. */
export function trueSeam(
  source: Piece,
  defaults: SeamDefaults,
  patternScale: number,
): {
  seam: Pt[];
  corners: number[];
  edges: EdgeSpec[];
  seamEdges: Pt[][];
  allowances: number[];
  k: number;
} {
  const k = sizeScaleOf(source, patternScale);
  const spec: SeamSpec =
    source.seam ??
    newSeamSpec(source.outline, { allowance: 0, hemAllowance: 0 });
  const g = seamGeometry(source.outline, spec, defaults, k);
  const seam = scalePts(g.seam, k);
  return {
    seam,
    corners: g.corners,
    edges: g.edges,
    seamEdges: g.seamEdges.map((e) => scalePts(e, k)),
    allowances: g.allowances,
    k,
  };
}

/**
 * A seam spec for a new outline whose edges take their kind and allowance
 * from the nearest source edge (within `tol` pt); other edges are seams.
 */
export function inheritSeamSpec(
  outline: Pt[],
  srcEdges: Pt[][],
  srcSpecs: EdgeSpec[],
  partial: Partial<SeamSpec> = {},
  tol = 2,
): SeamSpec {
  const spec = newSeamSpec(outline, partial);
  const idx = spec.corners.map((c) =>
    outline.findIndex((p) => p.x === c.x && p.y === c.y),
  );
  const edges = splitEdges(outline, idx);
  spec.edges = edges.map((e) => {
    const mid = pointAtLength(e, polylineLength(e) / 2);
    let best = -1;
    let bd = Infinity;
    srcEdges.forEach((se, i) => {
      const d = distToPolyline(mid, se);
      if (d < bd) {
        bd = d;
        best = i;
      }
    });
    if (best >= 0 && bd <= tol && srcSpecs[best]) {
      const s = srcSpecs[best];
      return defaultEdgeSpec({
        kind: s.kind,
        allowance: s.allowance,
        corner: s.corner,
      });
    }
    return defaultEdgeSpec();
  });
  return spec;
}

/** Move whole edges of a polygon (miter corners). Keeps the edge count. */
export function moveEdges(
  poly: Pt[],
  corners: number[],
  widths: number[],
): { poly: Pt[]; corners: number[] } {
  if (widths.every((w) => Math.abs(w) < 1e-9)) return { poly, corners };
  const r = offsetOutline(
    poly,
    corners,
    widths.map((w) => ({ width: w, corner: "miter" as const })),
  );
  const cs = increasing(
    r.cornerPoints.map((c) => {
      let bi = 0;
      let bd = Infinity;
      r.polygon.forEach((q, i) => {
        const d = Math.hypot(q.x - c.x, q.y - c.y);
        if (d < bd) {
          bd = d;
          bi = i;
        }
      });
      return bi;
    }),
  );
  return { poly: r.polygon, corners: cs };
}

/** Edge runs: the selected edges ordered as one contiguous run, or null. */
export function contiguousRun(
  selected: number[],
  count: number,
): number[] | null {
  const set = new Set(selected.filter((i) => i >= 0 && i < count));
  if (set.size === 0 || set.size >= count) return null;
  // Start where the previous edge is not selected.
  let start = -1;
  for (const i of Array.from(set)) {
    if (!set.has((i - 1 + count) % count)) {
      if (start >= 0) return null; // two runs
      start = i;
    }
  }
  if (start < 0) return null;
  const run: number[] = [];
  for (let i = start; set.has(i); i = (i + 1) % count) run.push(i);
  return run;
}

/**
 * Cut a band of `width` along the selected edges of a polygon. Returns the
 * band (facing) and the rest, or null when the edges aren't one contiguous
 * run or the band doesn't fit.
 */
export function facingSplit(
  poly: Pt[],
  corners: number[],
  selected: number[],
  width: number,
): { band: Pt[]; rest: Pt[] } | null {
  const edges = splitEdges(poly, corners);
  const run = contiguousRun(selected, edges.length);
  if (!run || width <= 0) return null;
  // The rest is the outline inset along the selected edges only. The
  // per-edge offset meets the other edges' lines exactly and removes the
  // swallowtails of curves tighter than the band width (a neckline).
  const rest = offsetOutline(
    poly,
    corners,
    edges.map((_, i) => ({ width: run.includes(i) ? -width : 0 })),
  ).polygon;
  if (rest.length < 3 || area(rest) < 1) return null;
  // The facing's inner edge: the part of the rest that left the boundary.
  const ring = [...poly, poly[0]];
  // Zero-width edges were simplified by up to NOISE: allow for it.
  const tol = 2 * NOISE;
  // Segments of the rest that are not on the outline.
  const m = rest.length;
  const off = rest.map((p, i) => {
    const q = rest[(i + 1) % m];
    const mid = { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 };
    return distToPolyline(mid, ring) > tol;
  });
  if (off.every((v) => !v) || off.every((v) => v)) return null;
  let best: number[] = [];
  for (let i = 0; i < m; i++) {
    if (!off[i] || off[(i - 1 + m) % m]) continue;
    const r: number[] = [];
    for (let j = i; off[j % m] && r.length < m; j++) r.push(j % m);
    if (r.length > best.length) best = r;
  }
  const inner = [
    ...best.map((i) => rest[i]),
    rest[(best[best.length - 1] + 1) % m],
  ];
  // Extend both ends a little so the path crosses the outline cleanly.
  const ext = (a: Pt, b: Pt) => add(a, mul(unit(sub(a, b)), 2));
  const path = [
    ext(inner[0], inner[1]),
    ...inner,
    ext(inner[inner.length - 1], inner[inner.length - 2]),
  ];
  const sides = splitByPath(poly, path);
  if (!sides) return null;
  const runLine = run.flatMap((i, k) =>
    k === 0 ? edges[i] : edges[i].slice(1),
  );
  const mid = pointAtLength(runLine, polylineLength(runLine) / 2);
  const onBoundary = (q: Pt[]) => distToPolyline(mid, [...q, q[0]]);
  const [a, c] = sides.map((q) => removeSpikes(q));
  const band = onBoundary(a) <= onBoundary(c) ? a : c;
  if (area(band) < 1) return null;
  return { band, rest: band === a ? c : a };
}

// ---------------------------------------------------------------------------
// Derivations
// ---------------------------------------------------------------------------

export interface DerivedGeometry {
  outline: Pt[];
  /** Seam spec for the new piece (undefined = outline is the cut line). */
  seam?: SeamSpec;
  /** Marks to add to the source piece (piece-local of the source). */
  sourceMarks?: DesignMark[];
  /** A problem key if the derivation failed. */
  error?: string;
}

function numP(p: DerivedParams, key: string, fallback = 0): number {
  const v = p[key];
  return typeof v === "number" && Number.isFinite(v) ? v : fallback;
}
function listP(p: DerivedParams, key: string): number[] {
  const v = p[key];
  return Array.isArray(v) ? v.filter((x) => Number.isInteger(x)) : [];
}

/**
 * Lining from a shell piece. Params: hemEdge (−1 = none), shorten (pt),
 * pleatEdge (−1 = none), pleat (pt), facingEdges (edge indices),
 * facingWidth (pt; the facing area is removed).
 */
export function deriveLining(
  source: Piece,
  defaults: SeamDefaults,
  patternScale: number,
  params: DerivedParams,
): DerivedGeometry {
  const t = trueSeam(source, defaults, patternScale);
  const n = t.seamEdges.length;
  const hemEdge = numP(params, "hemEdge", -1);
  const pleatEdge = numP(params, "pleatEdge", -1);
  const widths = Array.from({ length: n }, (_, i) => {
    let w = 0;
    if (i === hemEdge) w -= numP(params, "shorten");
    if (i === pleatEdge) w += numP(params, "pleat");
    return w;
  });
  let { poly, corners } = moveEdges(t.seam, t.corners, widths);
  const facingEdges = listP(params, "facingEdges");
  const fw = numP(params, "facingWidth");
  if (facingEdges.length && fw > 0) {
    const f = facingSplit(poly, corners, facingEdges, fw);
    if (!f) return { outline: poly, error: "facingFailed" };
    poly = f.rest;
    corners = detectCorners(poly);
  }
  // Edges keep the source's kinds where they still coincide (moved edges
  // are matched against the moved source edges).
  const moved = moveEdges(t.seam, t.corners, widths);
  const refEdges = splitEdges(moved.poly, moved.corners);
  const seam = inheritSeamSpec(poly, refEdges, t.edges, {});
  return { outline: poly, seam };
}

/** Facing: a band of `width` (pt) along `edges`. */
export function deriveFacing(
  source: Piece,
  defaults: SeamDefaults,
  patternScale: number,
  params: DerivedParams,
): DerivedGeometry {
  const t = trueSeam(source, defaults, patternScale);
  const f = facingSplit(
    t.seam,
    t.corners,
    listP(params, "edges"),
    numP(params, "width"),
  );
  if (!f) return { outline: t.seam, error: "facingFailed" };
  return {
    outline: f.band,
    seam: inheritSeamSpec(f.band, t.seamEdges, t.edges, {}),
  };
}

/**
 * Interfacing from any piece (usually a facing). mode "identical": same
 * shape and allowances; mode "net": the seam line (no allowance), inset by
 * `trim` pt to reduce bulk.
 */
export function deriveInterfacing(
  source: Piece,
  defaults: SeamDefaults,
  patternScale: number,
  params: DerivedParams,
): DerivedGeometry {
  const t = trueSeam(source, defaults, patternScale);
  if (params.mode === "identical") {
    const seam = inheritSeamSpec(t.seam, t.seamEdges, t.edges, {
      allowance: source.seam?.allowance ?? null,
      hemAllowance: source.seam?.hemAllowance ?? null,
      enabled: !!source.seam?.enabled,
    });
    return { outline: t.seam, seam };
  }
  const trim = numP(params, "trim");
  const outline =
    trim > 0
      ? moveEdges(
          t.seam,
          t.corners,
          t.seamEdges.map(() => -trim),
        ).poly
      : t.seam;
  return { outline };
}

/**
 * Hair canvas (canvas) or chest piece from a front: the seam line with no
 * allowance, inset by `inset`, optionally only the top `length` pt
 * (measured down the page from the highest point).
 */
export function deriveCanvas(
  source: Piece,
  defaults: SeamDefaults,
  patternScale: number,
  params: DerivedParams,
): DerivedGeometry {
  const t = trueSeam(source, defaults, patternScale);
  const inset = numP(params, "inset");
  let poly =
    inset > 0
      ? moveEdges(
          t.seam,
          t.corners,
          t.seamEdges.map(() => -inset),
        ).poly
      : t.seam;
  const length = numP(params, "length");
  if (length > 0) {
    const top = Math.min(...poly.map((p) => p.y));
    poly = clipHalfPlane(poly, { x: 0, y: top + length }, { x: -1, y: 0 });
  }
  if (poly.length < 3 || area(poly) < 1)
    return { outline: t.seam, error: "empty" };
  return { outline: poly };
}

/** Rectangle with optionally rounded bottom corners, centred on (0, 0). */
export function pocketOutline(
  width: number,
  height: number,
  radius = 0,
): {
  outline: Pt[];
  corners: number[];
} {
  const w = width / 2;
  const h = height / 2;
  const r = Math.max(0, Math.min(radius, w, height));
  if (r < 1e-6) {
    return {
      outline: [
        { x: -w, y: -h },
        { x: w, y: -h },
        { x: w, y: h },
        { x: -w, y: h },
      ],
      corners: [0, 1, 2, 3],
    };
  }
  const pts: Pt[] = [
    { x: -w, y: -h },
    { x: w, y: -h },
  ];
  const arc = (cx: number, cy: number, a0: number, a1: number) => {
    const steps = 12;
    for (let i = 0; i <= steps; i++) {
      const a = a0 + ((a1 - a0) * i) / steps;
      pts.push({ x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) });
    }
  };
  arc(w - r, h - r, 0, Math.PI / 2);
  arc(-w + r, h - r, Math.PI / 2, Math.PI);
  return { outline: cleanPolyline(pts, true), corners: [0, 1] };
}

/**
 * Patch pocket (EDIT-08): finished size width × height, a folded-back top
 * hem, `allowance` on the other edges, optional rounded bottom corners. The
 * placement mark on the source is centred at `at` (source piece-local).
 */
export function derivePatchPocket(
  source: Piece,
  patternScale: number,
  params: DerivedParams,
): DerivedGeometry {
  const width = numP(params, "width");
  const height = numP(params, "height");
  if (width <= 0 || height <= 0) return { outline: [], error: "size" };
  const { outline, corners } = pocketOutline(
    width,
    height,
    numP(params, "radius"),
  );
  const allowance = numP(params, "allowance");
  const hem = numP(params, "hem");
  const edges = corners.map((_, i) =>
    defaultEdgeSpec(
      i === 0
        ? { kind: "hem", allowance: hem }
        : { kind: "seam", allowance: allowance },
    ),
  );
  const seam: SeamSpec = {
    ...newSeamSpec(outline),
    corners: corners.map((i) => outline[i]),
    edges,
  };
  const k = sizeScaleOf(source, patternScale);
  const at = { x: numP(params, "atX"), y: numP(params, "atY") };
  const mark: DesignMark = {
    id: newId(),
    kind: "line",
    closed: true,
    label: "pocket",
    pts: outline.map((p) => ({ x: at.x + p.x / k, y: at.y + p.y / k })),
  };
  return { outline, seam, sourceMarks: [mark] };
}

/**
 * Inseam pocket bag (EDIT-08) at a side seam. Params: edge (source edge
 * index), from (pt along the edge to the top of the opening), opening (pt),
 * extend (pt above and below the opening), depth (pt).
 */
export function derivePocketBag(
  source: Piece,
  defaults: SeamDefaults,
  patternScale: number,
  params: DerivedParams,
): DerivedGeometry {
  const t = trueSeam(source, defaults, patternScale);
  const ei = numP(params, "edge", -1);
  const edge = t.seamEdges[ei];
  if (!edge) return { outline: [], error: "edge" };
  const L = polylineLength(edge);
  const from = numP(params, "from");
  const opening = numP(params, "opening");
  const extend = numP(params, "extend");
  const depth = numP(params, "depth");
  if (opening <= 0 || depth <= 0 || from + opening > L + 1e-6)
    return { outline: [], error: "size" };
  const s0 = Math.max(0, from - extend);
  const s1 = Math.min(L, from + opening + extend);
  const seg = slicePolyline(edge, s0, s1);
  const a = seg[0];
  const b = seg[seg.length - 1];
  const u = unit(sub(b, a));
  const chord = len(sub(b, a));
  const inward = mul(outwardNormal(u, orientationOf(t.seam)), -1);
  // U-shaped bag below the opening, back from b to a.
  const bag: Pt[] = [];
  const steps = 24;
  for (let i = 1; i < steps; i++) {
    const th = (Math.PI * i) / steps;
    const x = chord / 2 + (chord / 2) * Math.cos(th);
    const y = depth * Math.pow(Math.sin(th), 0.6);
    bag.push(add(add(a, mul(u, x)), mul(inward, y)));
  }
  const outline = cleanPolyline([...seg, ...bag], true);
  const seamEdgeSpec = t.edges[ei];
  const sideAllowance =
    seamEdgeSpec?.allowance ?? source.seam?.allowance ?? defaults.allowance;
  const seam: SeamSpec = {
    ...newSeamSpec(outline),
    corners: [seg[0], seg[seg.length - 1]],
    edges: [defaultEdgeSpec({ allowance: sideAllowance }), defaultEdgeSpec()],
  };
  // Notches on the source at the ends of the opening (source piece-local).
  const k = t.k;
  const notch = (s: number): DesignMark => {
    const p = pointAtLength(edge, s);
    // A short line into the piece (about 1 cm) marks the opening end.
    const q = add(p, mul(inward, Math.min(depth, 28)));
    return {
      id: newId(),
      kind: "line",
      closed: false,
      label: "pocket",
      pts: [
        { x: p.x / k, y: p.y / k },
        { x: q.x / k, y: q.y / k },
      ],
    };
  };
  return {
    outline,
    seam,
    sourceMarks: [notch(from), notch(from + opening)],
  };
}

/** Compute any derivation by kind. */
export function computeDerived(
  kind: DerivedKind,
  source: Piece,
  defaults: SeamDefaults,
  patternScale: number,
  params: DerivedParams,
): DerivedGeometry {
  switch (kind) {
    case "lining":
      return deriveLining(source, defaults, patternScale, params);
    case "facing":
      return deriveFacing(source, defaults, patternScale, params);
    case "interfacing":
      return deriveInterfacing(source, defaults, patternScale, params);
    case "canvas":
    case "chestPiece":
      return deriveCanvas(source, defaults, patternScale, params);
    case "patchPocket":
      return derivePatchPocket(source, patternScale, params);
    case "pocketBag":
      return derivePocketBag(source, defaults, patternScale, params);
  }
}

/**
 * A new derived piece next to its source (offset to the right by the
 * source's width plus a gap, once more for each piece already derived), inheriting grainline and fold where the
 * geometry is the source's.
 */
export function createDerivedPiece(args: {
  source: Piece;
  pieces: Piece[];
  patternScale: number;
  kind: DerivedKind;
  params: DerivedParams;
  geometry: DerivedGeometry;
  name: string;
  material: Material;
  customMaterial?: string;
  quantity: number;
  mirrorRule: MirrorRule;
  now?: number;
}): Piece {
  const { source, geometry, patternScale } = args;
  const k = sizeScaleOf(source, patternScale);
  const s = patternScale > 0 ? patternScale : 1;
  const own = args.kind === "patchPocket";
  const b = bounds(geometry.outline);
  const srcB = bounds(scalePts(source.outline, k));
  const anchor = own
    ? { x: b.x + b.width / 2, y: b.y + b.height / 2 }
    : { x: source.anchor.x * k, y: source.anchor.y * k };
  // Room for both pieces' allowances plus half an inch.
  const allowanceRoom =
    2 *
    Math.max(
      0,
      ...(geometry.seam?.edges ?? []).map((e) => e.allowance ?? 0),
      42.5,
    );
  const gap = 36 + allowanceRoom;
  const siblings = args.pieces.filter(
    (p) =>
      p.derived?.sourceId === source.id && p.derived.kind !== "patchPocket",
  ).length;
  const placement = own
    ? {
        x: source.placement.x + (srcB.width / 2 + b.width / 2 + gap) / s,
        y: source.placement.y,
        rotation: source.placement.rotation,
        mirrored: false,
      }
    : {
        ...source.placement,
        // Beside the source, after the pieces already derived from it.
        x: source.placement.x + ((srcB.width + gap) * (1 + siblings)) / s,
      };
  const scaleLine = (l: PtLine | null): PtLine | null =>
    l ? [scalePts([l[0]], k)[0], scalePts([l[1]], k)[0]] : null;
  const grainline: PtLine | null = own
    ? [
        { x: 0, y: b.height * 0.3 },
        { x: 0, y: -b.height * 0.3 },
      ]
    : scaleLine(source.grainline);
  const keepsFold =
    !own && args.kind !== "pocketBag" && source.onFold && !!source.foldLine;
  // A lining pleat added at the fold moves the fold line out by the pleat.
  const foldFor = (l: PtLine | null): PtLine | null => {
    if (!l || args.kind !== "lining") return l;
    const pleat = typeof args.params.pleat === "number" ? args.params.pleat : 0;
    if (pleat <= 0 || (args.params.pleatEdge ?? -1) === -1) return l;
    const d = unit(sub(l[1], l[0]));
    let nrm = { x: -d.y, y: d.x };
    const c = centroid(geometry.outline);
    if (dot(sub(c, l[0]), nrm) > 0) nrm = mul(nrm, -1);
    // Only if the fold line lies on the pleat edge (within 1 pt).
    const onEdge = geometry.outline.some(
      (p) => Math.abs(dot(sub(p, l[0]), nrm) - pleat) < 1,
    );
    return onEdge
      ? [add(l[0], mul(nrm, pleat)), add(l[1], mul(nrm, pleat))]
      : l;
  };
  return {
    id: newId(),
    source: { kind: "vector", origin: args.kind },
    outline: geometry.outline,
    holes: [],
    anchor,
    placement,
    name: args.name,
    number: nextPieceNumber(args.pieces),
    size: source.size,
    cuts: [
      newCutRequirement({
        material: args.material,
        customMaterial: args.customMaterial,
        quantity: args.quantity,
        mirrorRule: args.mirrorRule,
      }),
    ],
    onFold: keepsFold,
    foldLine: keepsFold ? foldFor(scaleLine(source.foldLine)) : null,
    grainline,
    nap: source.nap,
    notes: "",
    createdAt: args.now ?? Date.now(),
    seam: geometry.seam,
    derived: {
      sourceId: source.id,
      kind: args.kind,
      params: args.params,
      sourceSig: sourceSignature(source, patternScale),
    },
  };
}

/** Re-derive a piece from its (changed) source, keeping placement and metadata. */
export function rederive(
  piece: Piece,
  source: Piece,
  defaults: SeamDefaults,
  patternScale: number,
): { piece: Piece; error?: string } {
  const d = piece.derived;
  if (!d) return { piece };
  const g = computeDerived(d.kind, source, defaults, patternScale, d.params);
  if (g.error) return { piece, error: g.error };
  return {
    piece: {
      ...piece,
      outline: g.outline,
      seam: g.seam,
      derived: { ...d, sourceSig: sourceSignature(source, patternScale) },
    },
  };
}

/** Accept the source's change without re-deriving. */
export function acknowledgeSource(
  piece: Piece,
  source: Piece,
  patternScale: number,
): Piece {
  if (!piece.derived) return piece;
  return {
    ...piece,
    derived: {
      ...piece.derived,
      sourceSig: sourceSignature(source, patternScale),
    },
  };
}

// ---------------------------------------------------------------------------
// Tailoring: roll line and pad-stitching guides (NICHE-05)
// ---------------------------------------------------------------------------

/**
 * Pad-stitching guide rows parallel to the roll line, `spacing` apart, on
 * the lapel side (the smaller side of the piece cut by the roll line),
 * clipped to the polygon. Returns line segments.
 */
export function padStitchRows(
  poly: Pt[],
  roll: PtLine,
  spacing: number,
  maxRows = 60,
): PtLine[] {
  if (spacing <= 0 || poly.length < 3) return [];
  const d = unit(sub(roll[1], roll[0]));
  if (len(d) < 1e-9) return [];
  const b = bounds(poly);
  const L = Math.hypot(b.width, b.height) * 2;
  const sides = splitByPath(poly, [
    add(roll[0], mul(d, -L)),
    add(roll[1], mul(d, L)),
  ]);
  if (!sides) return [];
  const lapel = area(sides[0]) <= area(sides[1]) ? sides[0] : sides[1];
  const c = centroid(lapel);
  let n = { x: -d.y, y: d.x };
  if (dot(sub(c, roll[0]), n) < 0) n = mul(n, -1);
  const rows: PtLine[] = [];
  for (let k = 1; k <= maxRows; k++) {
    const off = mul(n, spacing * k);
    const p0 = add(roll[0], off);
    const p1 = add(p0, d);
    const ts = linePolygonIntersections([p0, p1], poly);
    if (ts.length < 2) break;
    for (let i = 0; i + 1 < ts.length; i += 2) {
      rows.push([add(p0, mul(d, ts[i])), add(p0, mul(d, ts[i + 1]))]);
    }
  }
  return rows;
}

/** Roll-line length (true pt) for the roll-line tape. */
export function rollLineLength(mark: DesignMark, k: number): number {
  return polylineLength(mark.pts) * k;
}

// ---------------------------------------------------------------------------
// Parsing
// ---------------------------------------------------------------------------

export function sanitizeDerived(v: any): DerivedSpec | undefined {
  if (!v || typeof v !== "object" || typeof v.sourceId !== "string")
    return undefined;
  if (!DERIVED_KINDS.includes(v.kind)) return undefined;
  const params: DerivedParams = {};
  if (v.params && typeof v.params === "object") {
    for (const [key, val] of Object.entries(v.params)) {
      if (
        (typeof val === "number" && Number.isFinite(val)) ||
        typeof val === "boolean" ||
        typeof val === "string"
      )
        params[key] = val;
      else if (Array.isArray(val))
        params[key] = val.filter(
          (x): x is number => typeof x === "number" && Number.isFinite(x),
        );
    }
  }
  return {
    sourceId: v.sourceId,
    kind: v.kind,
    params,
    sourceSig: typeof v.sourceSig === "string" ? v.sourceSig : "",
  };
}

export function sanitizeMarks(v: unknown): DesignMark[] | undefined {
  if (!Array.isArray(v)) return undefined;
  const out: DesignMark[] = [];
  for (const m of v) {
    if (!m || typeof m !== "object") continue;
    const pts = Array.isArray(m.pts)
      ? m.pts.filter(
          (p: any) => p && Number.isFinite(p.x) && Number.isFinite(p.y),
        )
      : [];
    if (pts.length < 2) continue;
    out.push({
      id: typeof m.id === "string" ? m.id : newId(),
      kind: m.kind === "roll" ? "roll" : "line",
      pts: pts.map((p: any) => ({ x: p.x, y: p.y })),
      closed: !!m.closed,
      label: typeof m.label === "string" ? m.label : "",
      padStitch: typeof m.padStitch === "boolean" ? m.padStitch : undefined,
      spacing:
        typeof m.spacing === "number" && m.spacing > 0 ? m.spacing : undefined,
      linkId: typeof m.linkId === "string" ? m.linkId : undefined,
    });
  }
  return out;
}
