/**
 * Pattern markings (MARK-01..06, DISP-10): typed marks in piece-local pt
 * (notches, dots, darts, pleats, buttonholes, pockets, placement and fold
 * lines, text), plus the pure geometry around them: wrong-side mirroring,
 * snapping to the outline, notch shapes, checklist helpers and the marking
 * method guidance. No DOM, no React.
 */
import { distToSegment, pointInShape, bounds } from "./geometry";
import { Piece, Pt, PtLine, newId } from "./model";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type NotchCount = 1 | 2 | 3;

interface MarkingBase {
  id: string;
  /** Free text note shown in the checklist. */
  note?: string;
}

export interface NotchMarking extends MarkingBase {
  type: "notch";
  /** On the outline. */
  at: Pt;
  /** Unit vector pointing out of the piece. */
  normal: Pt;
  count: NotchCount;
}
export interface DotMarking extends MarkingBase {
  type: "dot";
  at: Pt;
  /** Drill hole (needs a hole or awl), rather than a plain dot. */
  drill: boolean;
}
export interface DartMarking extends MarkingBase {
  type: "dart";
  /** The two leg ends (at the edge). */
  legs: [Pt, Pt];
  /** The dart point. */
  point: Pt;
}
export interface PleatMarking extends MarkingBase {
  type: "pleat";
  kind: "pleat" | "tuck";
  /** Fold line. The fabric is folded from the fold line towards the placement line. */
  fold: PtLine;
  placement: PtLine;
}
export interface ButtonholeMarking extends MarkingBase {
  type: "buttonhole";
  /** Centre. */
  at: Pt;
  /** Length in pt. */
  length: number;
  /** Direction in degrees in piece space (0 = along +x, clockwise on screen). */
  angle: number;
}
export interface PocketMarking extends MarkingBase {
  type: "pocket";
  /** Closed placement outline of the pocket. */
  points: Pt[];
}
export interface PlacementMarking extends MarkingBase {
  type: "placement";
  line: PtLine;
}
export interface FoldMarking extends MarkingBase {
  type: "fold";
  line: PtLine;
}
export interface TextMarking extends MarkingBase {
  type: "text";
  at: Pt;
  text: string;
}

export type Marking =
  | NotchMarking
  | DotMarking
  | DartMarking
  | PleatMarking
  | ButtonholeMarking
  | PocketMarking
  | PlacementMarking
  | FoldMarking
  | TextMarking;

export type MarkingType = Marking["type"];

export const MARKING_TYPES: MarkingType[] = [
  "notch",
  "dot",
  "dart",
  "pleat",
  "buttonhole",
  "pocket",
  "placement",
  "fold",
  "text",
];

/** Tools of the marking toolbar: marking types plus variants. */
export type MarkTool =
  | "notch1"
  | "notch2"
  | "notch3"
  | "dot"
  | "drill"
  | "dart"
  | "pleat"
  | "tuck"
  | "buttonhole"
  | "pocket"
  | "placement"
  | "fold"
  | "text";

export const MARK_TOOLS: MarkTool[] = [
  "notch1",
  "notch2",
  "notch3",
  "dot",
  "drill",
  "dart",
  "pleat",
  "tuck",
  "buttonhole",
  "pocket",
  "placement",
  "fold",
  "text",
];

export function markingTypeOfTool(tool: MarkTool): MarkingType {
  if (tool.startsWith("notch")) return "notch";
  if (tool === "drill") return "dot";
  if (tool === "tuck") return "pleat";
  return tool as MarkingType;
}

// ---------------------------------------------------------------------------
// Point helpers
// ---------------------------------------------------------------------------

const sub = (a: Pt, b: Pt): Pt => ({ x: a.x - b.x, y: a.y - b.y });
const add = (a: Pt, b: Pt): Pt => ({ x: a.x + b.x, y: a.y + b.y });
const mul = (a: Pt, k: number): Pt => ({ x: a.x * k, y: a.y * k });
const len = (a: Pt) => Math.hypot(a.x, a.y);
const unit = (a: Pt): Pt => {
  const l = len(a);
  return l === 0 ? { x: 1, y: 0 } : { x: a.x / l, y: a.y / l };
};
const mid = (a: Pt, b: Pt): Pt => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

// ---------------------------------------------------------------------------
// Wrong-side mirroring (MARK-02)
// ---------------------------------------------------------------------------

/** Mirror a point across the vertical line x = axisX. */
export function mirrorPoint(p: Pt, axisX: number): Pt {
  return { x: 2 * axisX - p.x, y: p.y };
}

function mirrorLine(l: PtLine, axisX: number): PtLine {
  return [mirrorPoint(l[0], axisX), mirrorPoint(l[1], axisX)];
}

/** Mirror one marking across x = axisX. Mirroring twice gives the original. */
export function mirrorMarking(m: Marking, axisX: number): Marking {
  switch (m.type) {
    case "notch":
      return {
        ...m,
        at: mirrorPoint(m.at, axisX),
        normal: { x: -m.normal.x, y: m.normal.y },
      };
    case "dot":
    case "text":
      return { ...m, at: mirrorPoint(m.at, axisX) };
    case "buttonhole": {
      let angle = (180 - m.angle) % 360;
      if (angle < 0) angle += 360;
      return { ...m, at: mirrorPoint(m.at, axisX), angle };
    }
    case "dart":
      return {
        ...m,
        legs: [mirrorPoint(m.legs[0], axisX), mirrorPoint(m.legs[1], axisX)],
        point: mirrorPoint(m.point, axisX),
      };
    case "pleat":
      return {
        ...m,
        fold: mirrorLine(m.fold, axisX),
        placement: mirrorLine(m.placement, axisX),
      };
    case "pocket":
      // Keep the winding order meaningful: reverse after mirroring.
      return {
        ...m,
        points: m.points.map((p) => mirrorPoint(p, axisX)).reverse(),
      };
    case "placement":
    case "fold":
      return { ...m, line: mirrorLine(m.line, axisX) };
  }
}

/**
 * The axis a piece is flipped about when it is turned over: its vertical
 * axis through the anchor (the outline's bounding-box centre for new pieces).
 */
export function flipAxisX(piece: Pick<Piece, "anchor">): number {
  return piece.anchor.x;
}

/**
 * The piece as it looks when turned over to the wrong side: outline, holes,
 * grainline, fold line and markings mirrored about its vertical axis, so the
 * projection re-aligns by the outline of the flipped fabric.
 */
export function wrongSideView(piece: Piece): Piece {
  const ax = flipAxisX(piece);
  const mp = (p: Pt) => mirrorPoint(p, ax);
  return {
    ...piece,
    outline: piece.outline.map(mp).reverse(),
    holes: piece.holes?.map((h) => h.map(mp).reverse()),
    foldLine: piece.foldLine ? mirrorLine(piece.foldLine, ax) : null,
    grainline: piece.grainline ? mirrorLine(piece.grainline, ax) : null,
    markings: (piece.markings ?? []).map((m) => mirrorMarking(m, ax)),
  };
}

/** The piece to display: the wrong-side view when flipped, otherwise itself. */
export function viewPiece(piece: Piece, wrongSide: boolean): Piece {
  return wrongSide ? wrongSideView(piece) : piece;
}

// ---------------------------------------------------------------------------
// Snapping to the outline
// ---------------------------------------------------------------------------

export interface OutlineSnap {
  point: Pt;
  /** Index of the edge (from outline[i] to outline[i+1]); holes follow the outline. */
  ring: number;
  edge: number;
  /** Parameter along the edge, 0..1. */
  t: number;
  /** Unit vector pointing out of the piece. */
  normal: Pt;
  /** Unit tangent along the edge. */
  tangent: Pt;
  distance: number;
}

/** Nearest point of the piece's outline (and holes) to `p`. */
export function snapToOutline(
  p: Pt,
  outline: Pt[],
  holes: Pt[][] = [],
  maxDistance = Infinity,
): OutlineSnap | null {
  const rings = [outline, ...holes];
  let best: OutlineSnap | null = null;
  rings.forEach((ring, ri) => {
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i];
      const b = ring[(i + 1) % ring.length];
      const d = distToSegment(p, a, b);
      if (best && d >= best.distance) continue;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const l2 = dx * dx + dy * dy;
      const t =
        l2 === 0
          ? 0
          : Math.max(
              0,
              Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2),
            );
      const point = { x: a.x + t * dx, y: a.y + t * dy };
      const tangent = unit({ x: dx, y: dy });
      let normal = { x: tangent.y, y: -tangent.x };
      // Outward = the side that is not inside the piece.
      const probe = add(point, mul(normal, 0.01 * Math.max(1, Math.sqrt(l2))));
      if (pointInShape(probe, outline, holes)) normal = mul(normal, -1);
      best = { point, ring: ri, edge: i, t, normal, tangent, distance: d };
    }
  });
  const found = best as OutlineSnap | null;
  return found && found.distance <= maxDistance ? found : null;
}

// ---------------------------------------------------------------------------
// Notch shapes (MARK-05)
// ---------------------------------------------------------------------------

export type NotchStyle = "snip" | "triangle" | "pattern";

export interface NotchShapes {
  /** Line segments (piece-local pt). */
  lines: PtLine[];
  /** Closed polygons (outward triangles). */
  polygons: Pt[][];
  /** Snip depth actually used, pt. */
  depth: number;
  /** The wanted snip depth exceeded half the allowance and was cut back. */
  clamped: boolean;
}

export interface NotchParams {
  style: NotchStyle;
  /** Wanted snip depth in pt (snip and pattern ticks). */
  depth: number;
  /** Seam allowance in pt; snips never exceed half of it. */
  allowance: number;
  /** Spacing between notches of a double/triple in pt. */
  spacing: number;
  /** Width of one outward triangle in pt. */
  triangleWidth: number;
  /** Height of one outward triangle in pt. */
  triangleHeight: number;
}

/** Largest snip depth that is safe for a seam allowance (half of it). */
export function maxSnipDepth(allowance: number): number {
  return Math.max(0, allowance / 2);
}

export function notchShapes(
  m: Pick<NotchMarking, "at" | "normal" | "count">,
  params: NotchParams,
  tangentHint?: Pt,
): NotchShapes {
  const n = unit(m.normal);
  const tan = tangentHint ? unit(tangentHint) : { x: -n.y, y: n.x };
  const safe = maxSnipDepth(params.allowance);
  const clamped = params.style === "snip" && params.depth > safe + 1e-9;
  const depth =
    params.style === "snip" ? Math.min(params.depth, safe) : params.depth;
  const lines: PtLine[] = [];
  const polygons: Pt[][] = [];
  const count = m.count;
  const pitch =
    params.style === "triangle" ? params.triangleWidth : params.spacing;
  for (let i = 0; i < count; i++) {
    const offset = (i - (count - 1) / 2) * pitch;
    const base = add(m.at, mul(tan, offset));
    if (params.style === "triangle") {
      const half = params.triangleWidth / 2;
      polygons.push([
        add(base, mul(tan, -half)),
        add(base, mul(tan, half)),
        add(base, mul(n, params.triangleHeight)),
      ]);
    } else if (params.style === "snip") {
      lines.push([base, add(base, mul(n, -depth))]);
    } else {
      // As drawn on the pattern: a tick across the edge.
      lines.push([add(base, mul(n, depth * 0.25)), add(base, mul(n, -depth))]);
    }
  }
  return { lines, polygons, depth, clamped };
}

// ---------------------------------------------------------------------------
// Creating markings from clicks
// ---------------------------------------------------------------------------

/** How many points a tool needs. */
export function pointsNeeded(tool: MarkTool): number {
  switch (tool) {
    case "dart":
      return 3;
    case "pleat":
    case "tuck":
      return 4;
    case "pocket":
      return 4;
    case "buttonhole":
    case "placement":
    case "fold":
      return 2;
    default:
      return 1;
  }
}

export interface BuildContext {
  outline: Pt[];
  holes?: Pt[][];
  text?: string;
  /** Default buttonhole length in pt, used when one point is given. */
  buttonholeLength?: number;
}

/** Snap a click for tools whose points belong on the outline. */
export function snapForTool(
  tool: MarkTool,
  index: number,
  p: Pt,
  ctx: BuildContext,
): Pt {
  if (markingTypeOfTool(tool) === "notch") {
    return snapToOutline(p, ctx.outline, ctx.holes)?.point ?? p;
  }
  if (tool === "dart" && index < 2) {
    return snapToOutline(p, ctx.outline, ctx.holes)?.point ?? p;
  }
  return p;
}

/** Build a marking from the collected points, or null if more are needed. */
export function buildMarking(
  tool: MarkTool,
  points: Pt[],
  ctx: BuildContext,
): Marking | null {
  if (points.length < pointsNeeded(tool)) return null;
  const id = newId();
  switch (tool) {
    case "notch1":
    case "notch2":
    case "notch3": {
      const snap = snapToOutline(points[0], ctx.outline, ctx.holes);
      if (!snap) return null;
      return {
        id,
        type: "notch",
        at: snap.point,
        normal: snap.normal,
        count: Number(tool.slice(5)) as NotchCount,
      };
    }
    case "dot":
    case "drill":
      return { id, type: "dot", at: points[0], drill: tool === "drill" };
    case "dart":
      return {
        id,
        type: "dart",
        legs: [points[0], points[1]],
        point: points[2],
      };
    case "pleat":
    case "tuck":
      return {
        id,
        type: "pleat",
        kind: tool === "tuck" ? "tuck" : "pleat",
        fold: [points[0], points[1]],
        placement: [points[2], points[3]],
      };
    case "buttonhole": {
      const d = sub(points[1], points[0]);
      return {
        id,
        type: "buttonhole",
        at: mid(points[0], points[1]),
        length: len(d),
        angle: normDeg((Math.atan2(d.y, d.x) * 180) / Math.PI),
      };
    }
    case "pocket":
      return { id, type: "pocket", points: points.slice(0, 4) };
    case "placement":
      return { id, type: "placement", line: [points[0], points[1]] };
    case "fold":
      return { id, type: "fold", line: [points[0], points[1]] };
    case "text":
      return {
        id,
        type: "text",
        at: points[0],
        text: (ctx.text ?? "").trim() || "*",
      };
  }
}

function normDeg(a: number): number {
  const r = a % 360;
  return r < 0 ? r + 360 : r;
}

/** Endpoints of a buttonhole. */
export function buttonholeEnds(m: ButtonholeMarking): PtLine {
  const r = (m.angle * Math.PI) / 180;
  const d = {
    x: (Math.cos(r) * m.length) / 2,
    y: (Math.sin(r) * m.length) / 2,
  };
  return [sub(m.at, d), add(m.at, d)];
}

/** A representative point of a marking (for highlighting and centring). */
export function markingAnchor(m: Marking): Pt {
  switch (m.type) {
    case "notch":
    case "dot":
    case "text":
    case "buttonhole":
      return m.at;
    case "dart":
      return m.point;
    case "pleat":
      return mid(
        mid(m.fold[0], m.fold[1]),
        mid(m.placement[0], m.placement[1]),
      );
    case "pocket": {
      const b = bounds(m.points);
      return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
    }
    case "placement":
    case "fold":
      return mid(m.line[0], m.line[1]);
  }
}

/** Replace the point set of a marking (used when editing). */
export function updateMarking(
  piece: Piece,
  id: string,
  patch: Partial<Marking>,
): Piece {
  return {
    ...piece,
    markings: (piece.markings ?? []).map((m) =>
      m.id === id ? ({ ...m, ...patch } as Marking) : m,
    ),
  };
}

export function addMarking(piece: Piece, m: Marking): Piece {
  return { ...piece, markings: [...(piece.markings ?? []), m] };
}

export function removeMarking(piece: Piece, id: string): Piece {
  return {
    ...piece,
    markings: (piece.markings ?? []).filter((m) => m.id !== id),
    markingsDone: (piece.markingsDone ?? []).filter((x) => x !== id),
  };
}

// ---------------------------------------------------------------------------
// Placement vs. marking views (MARK-06)
// ---------------------------------------------------------------------------

export type MarkingView = "marks" | "placement";

/** Marks that can be placed by eye on the right side without marking. */
export function isPlacementType(m: Marking): boolean {
  return (
    m.type === "pocket" || m.type === "placement" || m.type === "buttonhole"
  );
}

export function visibleInView(m: Marking, view: MarkingView): boolean {
  return view === "marks" ? true : isPlacementType(m);
}

// ---------------------------------------------------------------------------
// Checklist (MARK-03)
// ---------------------------------------------------------------------------

export function isDone(piece: Piece, id: string): boolean {
  return (piece.markingsDone ?? []).includes(id);
}

export function setDone(piece: Piece, id: string, done: boolean): Piece {
  const rest = (piece.markingsDone ?? []).filter((x) => x !== id);
  return { ...piece, markingsDone: done ? [...rest, id] : rest };
}

export function checklistProgress(
  piece: Piece,
  view: MarkingView = "marks",
): { done: number; total: number } {
  const items = (piece.markings ?? []).filter((m) => visibleInView(m, view));
  return {
    total: items.length,
    done: items.filter((m) => isDone(piece, m.id)).length,
  };
}

/**
 * The mark to highlight: the explicitly chosen one if it is visible,
 * otherwise the first one not yet done.
 */
export function currentMarking(
  piece: Piece,
  view: MarkingView,
  chosenId: string | null,
): Marking | null {
  const items = (piece.markings ?? []).filter((m) => visibleInView(m, view));
  const chosen = chosenId ? items.find((m) => m.id === chosenId) : undefined;
  return chosen ?? items.find((m) => !isDone(piece, m.id)) ?? null;
}

/** Id of the next (or previous) mark in the list, wrapping around. */
export function stepMarking(
  piece: Piece,
  view: MarkingView,
  fromId: string | null,
  direction: 1 | -1,
): string | null {
  const items = (piece.markings ?? []).filter((m) => visibleInView(m, view));
  if (items.length === 0) return null;
  const i = items.findIndex((m) => m.id === fromId);
  if (i < 0) return items[direction === 1 ? 0 : items.length - 1].id;
  return items[(i + direction + items.length) % items.length].id;
}

/** After ticking `id`, the next mark that is not done (null when all done). */
export function nextUndone(
  piece: Piece,
  view: MarkingView,
  afterId: string | null,
): string | null {
  const items = (piece.markings ?? []).filter((m) => visibleInView(m, view));
  if (items.length === 0) return null;
  const start = Math.max(
    0,
    items.findIndex((m) => m.id === afterId),
  );
  for (let k = 1; k <= items.length; k++) {
    const m = items[(start + k) % items.length];
    if (!isDone(piece, m.id)) return m.id;
  }
  return null;
}

// ---------------------------------------------------------------------------
// Marking method guidance (MARK-04)
// ---------------------------------------------------------------------------

export type FabricKind =
  | "any"
  | "cotton"
  | "wool"
  | "silk"
  | "knit"
  | "pile"
  | "leather";

export const FABRIC_KINDS: FabricKind[] = [
  "any",
  "cotton",
  "wool",
  "silk",
  "knit",
  "pile",
  "leather",
];

export type MarkMethod =
  | "snip"
  | "triangle"
  | "tack"
  | "chalk"
  | "heatPen"
  | "threadTrace"
  | "awl";

export interface MethodAdvice {
  method: MarkMethod;
  /** The method needs a test on a scrap first. */
  testFirst: boolean;
}

/** Suggest how to transfer a mark of this type on this fabric; null = no marking (text). */
export function suggestMethod(
  fabric: FabricKind,
  type: MarkingType,
  notchStyle: NotchStyle = "snip",
): MethodAdvice | null {
  const adv = (method: MarkMethod): MethodAdvice => ({
    method,
    testFirst: method === "heatPen",
  });
  if (type === "text") return null;
  if (type === "notch") {
    if (notchStyle === "triangle") return adv("triangle");
    if (fabric === "leather" || fabric === "silk" || fabric === "knit")
      return adv("triangle");
    return adv("snip");
  }
  const point = type === "dot" || type === "dart";
  switch (fabric) {
    case "leather":
      return adv("awl");
    case "pile":
      return adv(point ? "tack" : "threadTrace");
    case "wool":
      return adv("chalk");
    case "silk":
      return adv(point ? "tack" : "threadTrace");
    case "cotton":
      return adv("heatPen");
    case "knit":
      return adv(point ? "tack" : "chalk");
    default:
      return adv("chalk");
  }
}

// ---------------------------------------------------------------------------
// Settings (global)
// ---------------------------------------------------------------------------

export const MARKING_SETTINGS_KEY = "markingSettings";

export interface MarkingSettings {
  notchStyle: NotchStyle;
  /** Snip depth in mm (limited to half the seam allowance). */
  snipDepthMm: number;
  /** Seam allowance in mm, used for the snip depth limit. */
  allowanceMm: number;
  /** Symbol size multiplier (DISP-10). */
  symbolScale: number;
  fabric: FabricKind;
  showTips: boolean;
}

export function defaultMarkingSettings(): MarkingSettings {
  return {
    notchStyle: "snip",
    snipDepthMm: 5,
    allowanceMm: 15,
    symbolScale: 1.5,
    fabric: "any",
    showTips: true,
  };
}

function clampNum(v: unknown, lo: number, hi: number, d: number): number {
  return typeof v === "number" && Number.isFinite(v)
    ? Math.max(lo, Math.min(hi, v))
    : d;
}

export function parseMarkingSettings(json: string | null): MarkingSettings {
  const d = defaultMarkingSettings();
  if (!json) return d;
  let raw: any;
  try {
    raw = JSON.parse(json);
  } catch {
    return d;
  }
  if (!raw || typeof raw !== "object") return d;
  const one = <T extends string>(v: unknown, vals: T[], fb: T): T =>
    vals.includes(v as T) ? (v as T) : fb;
  return {
    notchStyle: one(
      raw.notchStyle,
      ["snip", "triangle", "pattern"],
      d.notchStyle,
    ),
    snipDepthMm: clampNum(raw.snipDepthMm, 1, 30, d.snipDepthMm),
    allowanceMm: clampNum(raw.allowanceMm, 1, 100, d.allowanceMm),
    symbolScale: clampNum(raw.symbolScale, 1, 4, d.symbolScale),
    fabric: one(raw.fabric, FABRIC_KINDS, d.fabric),
    showTips: typeof raw.showTips === "boolean" ? raw.showTips : d.showTips,
  };
}

// ---------------------------------------------------------------------------
// Persistence helpers (used by storage.ts)
// ---------------------------------------------------------------------------

function num(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}
function pt(v: any): Pt | null {
  if (!v || typeof v !== "object") return null;
  const x = num(v.x);
  const y = num(v.y);
  return x === null || y === null ? null : { x, y };
}
function pts(v: unknown, n?: number): Pt[] | null {
  if (!Array.isArray(v)) return null;
  const out = v.map(pt);
  if (out.some((p) => p === null)) return null;
  if (n !== undefined && out.length !== n) return null;
  return out as Pt[];
}

/** Defensive parse of one stored marking; null when unusable. */
export function sanitizeMarking(v: any): Marking | null {
  if (!v || typeof v !== "object" || typeof v.type !== "string") return null;
  const id = typeof v.id === "string" && v.id ? v.id : newId();
  const note = typeof v.note === "string" && v.note ? v.note : undefined;
  const base = note ? { id, note } : { id };
  switch (v.type) {
    case "notch": {
      const at = pt(v.at);
      const normal = pt(v.normal);
      if (!at || !normal) return null;
      const count = [1, 2, 3].includes(v.count) ? (v.count as NotchCount) : 1;
      return { ...base, type: "notch", at, normal: unit(normal), count };
    }
    case "dot": {
      const at = pt(v.at);
      return at ? { ...base, type: "dot", at, drill: !!v.drill } : null;
    }
    case "dart": {
      const legs = pts(v.legs, 2);
      const point = pt(v.point);
      return legs && point
        ? { ...base, type: "dart", legs: [legs[0], legs[1]], point }
        : null;
    }
    case "pleat": {
      const fold = pts(v.fold, 2);
      const placement = pts(v.placement, 2);
      return fold && placement
        ? {
            ...base,
            type: "pleat",
            kind: v.kind === "tuck" ? "tuck" : "pleat",
            fold: [fold[0], fold[1]],
            placement: [placement[0], placement[1]],
          }
        : null;
    }
    case "buttonhole": {
      const at = pt(v.at);
      const length = num(v.length);
      if (!at || length === null || length < 0) return null;
      return {
        ...base,
        type: "buttonhole",
        at,
        length,
        angle: normDeg(num(v.angle) ?? 0),
      };
    }
    case "pocket": {
      const points = pts(v.points);
      return points && points.length >= 3
        ? { ...base, type: "pocket", points }
        : null;
    }
    case "placement":
    case "fold": {
      const l = pts(v.line, 2);
      return l ? { ...base, type: v.type, line: [l[0], l[1]] } : null;
    }
    case "text": {
      const at = pt(v.at);
      return at && typeof v.text === "string"
        ? { ...base, type: "text", at, text: v.text }
        : null;
    }
  }
  return null;
}

export function sanitizeMarkings(v: unknown): Marking[] {
  if (!Array.isArray(v)) return [];
  const seen = new Set<string>();
  const out: Marking[] = [];
  for (const raw of v) {
    const m = sanitizeMarking(raw);
    if (!m || seen.has(m.id)) continue;
    seen.add(m.id);
    out.push(m);
  }
  return out;
}
