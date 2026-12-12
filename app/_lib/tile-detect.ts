/**
 * Detection on the vector content of tiled pattern pages: the printed trim
 * border or crop marks, registration targets, and how well lines continue
 * across the seams between pages.
 *
 * All coordinates are displayed page coordinates in PDF points with the
 * origin at the top-left of the page and y pointing down (see tile-layout.ts).
 */
import { TileOffset, TrimMargins } from "./interfaces/stitch-settings";
import {
  Affine,
  applyAffine,
  invertAffine,
  multiply,
  neighbourPairs,
  pageToDisplayMatrix,
  TileLayout,
  TilePlacement,
  tileMatrix,
} from "./tile-layout";

export interface Pt {
  x: number;
  y: number;
}

export interface Subpath {
  points: Pt[];
  closed: boolean;
  curved: boolean;
}

export interface VectorPath {
  subpaths: Subpath[];
  stroke: boolean;
  fill: boolean;
}

export interface Segment {
  a: Pt;
  b: Pt;
  stroke: boolean;
  curve: boolean;
}

export interface PageGeometry {
  page: number;
  width: number;
  height: number;
  paths: VectorPath[];
  segments: Segment[];
}

/** Operator codes from pdf.js (pdfjs-dist 3.x `OPS`). */
export const OPS = {
  save: 10,
  restore: 11,
  transform: 12,
  moveTo: 13,
  lineTo: 14,
  curveTo: 15,
  curveTo2: 16,
  curveTo3: 17,
  closePath: 18,
  rectangle: 19,
  stroke: 20,
  closeStroke: 21,
  fill: 22,
  eoFill: 23,
  fillStroke: 24,
  eoFillStroke: 25,
  closeFillStroke: 26,
  closeEOFillStroke: 27,
  endPath: 28,
  paintFormXObjectBegin: 74,
  paintFormXObjectEnd: 75,
  beginAnnotation: 80,
  endAnnotation: 81,
  constructPath: 91,
} as const;

const CURVE_STEPS = 8;

function cubic(p0: Pt, p1: Pt, p2: Pt, p3: Pt, t: number): Pt {
  const u = 1 - t;
  return {
    x:
      u * u * u * p0.x +
      3 * u * u * t * p1.x +
      3 * u * t * t * p2.x +
      t * t * t * p3.x,
    y:
      u * u * u * p0.y +
      3 * u * u * t * p1.y +
      3 * u * t * t * p2.y +
      t * t * t * p3.y,
  };
}

/**
 * Turns a pdf.js operator list into flattened vector paths in displayed page
 * coordinates. toDisplay maps PDF user space to displayed page coordinates.
 */
export function extractPaths(
  fnArray: ArrayLike<number>,
  argsArray: ArrayLike<any>,
  toDisplay: Affine,
): VectorPath[] {
  const paths: VectorPath[] = [];
  const stack: Affine[] = [];
  let ctm: Affine = [1, 0, 0, 1, 0, 0];
  let pending: Subpath[] = [];
  let current: Subpath | null = null;
  let annotationDepth = 0;

  const toPage = (x: number, y: number) =>
    applyAffine(toDisplay, applyAffine(ctm, { x, y }));

  function startSubpath(p: Pt) {
    current = { points: [p], closed: false, curved: false };
    pending.push(current);
  }
  function lastPoint(): Pt | null {
    if (!current || current.points.length === 0) return null;
    return current.points[current.points.length - 1];
  }
  function addCurve(c1: Pt, c2: Pt, end: Pt, start: Pt) {
    if (!current) startSubpath(start);
    for (let i = 1; i <= CURVE_STEPS; i++) {
      current!.points.push(cubic(start, c1, c2, end, i / CURVE_STEPS));
    }
    current!.curved = true;
  }
  function paint(stroke: boolean, fill: boolean, close: boolean) {
    if (close && current) current.closed = true;
    const subpaths = pending.filter((s) => s.points.length > 1);
    if (subpaths.length > 0 && annotationDepth === 0) {
      paths.push({ subpaths, stroke, fill });
    }
    pending = [];
    current = null;
  }

  for (let i = 0; i < fnArray.length; i++) {
    const fn = fnArray[i];
    const args = argsArray[i];
    switch (fn) {
      case OPS.save:
        stack.push(ctm);
        break;
      case OPS.restore:
        ctm = stack.pop() ?? ctm;
        break;
      case OPS.transform:
        ctm = multiply(ctm, args as Affine);
        break;
      case OPS.paintFormXObjectBegin:
        stack.push(ctm);
        if (Array.isArray(args?.[0]) && args[0].length === 6) {
          ctm = multiply(ctm, args[0] as Affine);
        }
        break;
      case OPS.paintFormXObjectEnd:
        ctm = stack.pop() ?? ctm;
        break;
      case OPS.beginAnnotation:
        annotationDepth++;
        break;
      case OPS.endAnnotation:
        annotationDepth = Math.max(0, annotationDepth - 1);
        break;
      case OPS.constructPath: {
        const ops: number[] = args[0];
        const coords: number[] = args[1];
        let j = 0;
        for (const op of ops) {
          switch (op) {
            case OPS.moveTo:
              startSubpath(toPage(coords[j], coords[j + 1]));
              j += 2;
              break;
            case OPS.lineTo: {
              const p = toPage(coords[j], coords[j + 1]);
              if (!current) startSubpath(p);
              else current.points.push(p);
              j += 2;
              break;
            }
            case OPS.curveTo: {
              const start = lastPoint() ?? toPage(coords[j], coords[j + 1]);
              addCurve(
                toPage(coords[j], coords[j + 1]),
                toPage(coords[j + 2], coords[j + 3]),
                toPage(coords[j + 4], coords[j + 5]),
                start,
              );
              j += 6;
              break;
            }
            case OPS.curveTo2: {
              // v: first control point is the current point
              const start = lastPoint() ?? toPage(coords[j], coords[j + 1]);
              addCurve(
                start,
                toPage(coords[j], coords[j + 1]),
                toPage(coords[j + 2], coords[j + 3]),
                start,
              );
              j += 4;
              break;
            }
            case OPS.curveTo3: {
              // y: second control point is the end point
              const end = toPage(coords[j + 2], coords[j + 3]);
              const start = lastPoint() ?? end;
              addCurve(toPage(coords[j], coords[j + 1]), end, end, start);
              j += 4;
              break;
            }
            case OPS.closePath:
              if (current) {
                current.closed = true;
                const first: Pt = (current as Subpath).points[0];
                current = { points: [first], closed: false, curved: false };
                pending.push(current);
              }
              break;
            case OPS.rectangle: {
              const [x, y, w, h] = coords.slice(j, j + 4);
              pending.push({
                points: [
                  toPage(x, y),
                  toPage(x + w, y),
                  toPage(x + w, y + h),
                  toPage(x, y + h),
                ],
                closed: true,
                curved: false,
              });
              current = null;
              j += 4;
              break;
            }
          }
        }
        break;
      }
      case OPS.stroke:
        paint(true, false, false);
        break;
      case OPS.closeStroke:
        paint(true, false, true);
        break;
      case OPS.fill:
      case OPS.eoFill:
        paint(false, true, true);
        break;
      case OPS.fillStroke:
      case OPS.eoFillStroke:
        paint(true, true, false);
        break;
      case OPS.closeFillStroke:
      case OPS.closeEOFillStroke:
        paint(true, true, true);
        break;
      case OPS.endPath:
        // Clipping path or invisible path: not drawn
        pending = [];
        current = null;
        break;
    }
  }
  return paths;
}

export function pathSegments(paths: VectorPath[]): Segment[] {
  const segments: Segment[] = [];
  for (const path of paths) {
    for (const sp of path.subpaths) {
      const pts = sp.points;
      const n = pts.length;
      const last = sp.closed ? n : n - 1;
      for (let i = 0; i < last; i++) {
        const a = pts[i];
        const b = pts[(i + 1) % n];
        if (a.x === b.x && a.y === b.y) continue;
        segments.push({ a, b, stroke: path.stroke, curve: sp.curved });
      }
    }
  }
  return segments;
}

/** Minimal structural type of a pdf.js page, so this file has no pdf.js import. */
export interface PdfPageLike {
  pageNumber: number;
  view: number[];
  rotate: number;
  userUnit?: number;
  getViewport(params: { scale: number }): { width: number; height: number };
  getOperatorList(): Promise<{ fnArray: number[]; argsArray: any[] }>;
}

export async function loadPageGeometry(
  page: PdfPageLike,
): Promise<PageGeometry> {
  const uu = page.userUnit || 1;
  const viewport = page.getViewport({ scale: 1 });
  const [x0, y0, x1, y1] = page.view;
  const toDisplay = multiply(
    [uu, 0, 0, uu, 0, 0],
    pageToDisplayMatrix([x0, y0, x1, y1], page.rotate),
  );
  const ops = await page.getOperatorList();
  const paths = extractPaths(ops.fnArray, ops.argsArray, toDisplay);
  return {
    page: page.pageNumber,
    width: viewport.width * uu,
    height: viewport.height * uu,
    paths,
    segments: pathSegments(paths),
  };
}

// ---------------------------------------------------------------------------
// Trim detection
// ---------------------------------------------------------------------------

interface AxisLine {
  /** Fixed coordinate: y for horizontal lines, x for vertical lines */
  at: number;
  from: number;
  to: number;
}

const AXIS_TOLERANCE = 0.25;

function axisLines(
  segments: Segment[],
  horizontal: boolean,
  minLength: number,
  maxLength: number = Infinity,
  merge: boolean = true,
): AxisLine[] {
  const lines: AxisLine[] = [];
  for (const s of segments) {
    if (!s.stroke || s.curve) continue;
    const dFixed = horizontal ? s.b.y - s.a.y : s.b.x - s.a.x;
    if (Math.abs(dFixed) > AXIS_TOLERANCE) continue;
    const at = horizontal ? (s.a.y + s.b.y) / 2 : (s.a.x + s.b.x) / 2;
    const p = horizontal ? s.a.x : s.a.y;
    const q = horizontal ? s.b.x : s.b.y;
    lines.push({ at, from: Math.min(p, q), to: Math.max(p, q) });
  }
  const merged = merge ? mergeLines(lines) : lines;
  return merged.filter((l) => {
    const len = l.to - l.from;
    return len >= minLength && len <= maxLength;
  });
}

/** Joins collinear pieces of the same line (dashes, or a line drawn in parts). */
function mergeLines(lines: AxisLine[], gap: number = 3): AxisLine[] {
  const sorted = [...lines].sort((a, b) => a.at - b.at || a.from - b.from);
  const result: AxisLine[] = [];
  for (const l of sorted) {
    const prev = result[result.length - 1];
    if (prev && Math.abs(prev.at - l.at) <= 0.5 && l.from <= prev.to + gap) {
      prev.to = Math.max(prev.to, l.to);
    } else {
      result.push({ ...l });
    }
  }
  return result;
}

function coverage(lines: AxisLine[], at: number, from: number, to: number) {
  const tol = 3;
  const parts = lines
    .filter((l) => Math.abs(l.at - at) <= tol)
    .map((l) => [Math.max(from, l.from), Math.min(to, l.to)])
    .filter(([a, b]) => b > a)
    .sort((p, q) => p[0] - q[0]);
  let covered = 0;
  let end = from;
  for (const [a, b] of parts) {
    if (b <= end) continue;
    covered += b - Math.max(a, end);
    end = b;
  }
  return to > from ? covered / (to - from) : 0;
}

export type TrimMethod = "border" | "cropMarks";

export interface TrimDetection {
  method: TrimMethod;
  margins: TrimMargins;
}

const MIN_INSET = 0.5;
const MAX_INSET_FRACTION = 0.35;

function validMargins(m: TrimMargins, width: number, height: number) {
  return (
    m.left >= MIN_INSET &&
    m.right >= MIN_INSET &&
    m.top >= MIN_INSET &&
    m.bottom >= MIN_INSET &&
    m.left <= width * MAX_INSET_FRACTION &&
    m.right <= width * MAX_INSET_FRACTION &&
    m.top <= height * MAX_INSET_FRACTION &&
    m.bottom <= height * MAX_INSET_FRACTION
  );
}

/** The largest stroked axis-aligned rectangle inset from the page edges. */
export function detectBorder(
  segments: Segment[],
  width: number,
  height: number,
): TrimMargins | null {
  const tol = 6;
  const hLines = axisLines(segments, true, width * 0.4);
  const vLines = axisLines(segments, false, height * 0.4);
  let best: TrimMargins | null = null;
  let bestArea = 0;
  for (const top of hLines) {
    for (const bottom of hLines) {
      if (bottom.at - top.at < height * 0.4) continue;
      if (
        Math.abs(top.from - bottom.from) > tol ||
        Math.abs(top.to - bottom.to) > tol
      ) {
        continue;
      }
      const left = (top.from + bottom.from) / 2;
      const right = (top.to + bottom.to) / 2;
      const area = (right - left) * (bottom.at - top.at);
      if (area <= bestArea) continue;
      const leftLine = vLines.find(
        (v) =>
          Math.abs(v.at - left) <= tol &&
          coverage(vLines, v.at, top.at, bottom.at) >= 0.8,
      );
      const rightLine = vLines.find(
        (v) =>
          Math.abs(v.at - right) <= tol &&
          coverage(vLines, v.at, top.at, bottom.at) >= 0.8,
      );
      if (!leftLine || !rightLine) continue;
      const margins = {
        top: top.at,
        bottom: height - bottom.at,
        left: leftLine.at,
        right: width - rightLine.at,
      };
      if (!validMargins(margins, width, height)) continue;
      best = margins;
      bestArea = area;
    }
  }
  return best;
}

/** True if p is at (or beyond) an end of the line, not in its middle. */
function nearEnd(l: AxisLine, p: number, slack = 2) {
  return p <= l.from + slack || p >= l.to - slack;
}

function distanceToLine(l: AxisLine, along: number, across: number) {
  const d = along < l.from ? l.from - along : along > l.to ? along - l.to : 0;
  return Math.hypot(d, across - l.at);
}

/**
 * Corner crop marks: at each corner, a short vertical and a short horizontal
 * line whose extensions meet at the trim corner (an L shape, or two separate
 * marks outside the corner).
 */
export function detectCropMarks(
  segments: Segment[],
  width: number,
  height: number,
): TrimMargins | null {
  const maxDistance = 40;
  const hLines = axisLines(segments, true, 4, 60, false);
  const vLines = axisLines(segments, false, 4, 60, false);
  const regionX = width * 0.3;
  const regionY = height * 0.3;
  const corners = [
    { left: true, top: true },
    { left: false, top: true },
    { left: false, top: false },
    { left: true, top: false },
  ];
  const found: (Pt | null)[] = corners.map(({ left, top }) => {
    const inX = (x: number) => (left ? x <= regionX : x >= width - regionX);
    const inY = (y: number) => (top ? y <= regionY : y >= height - regionY);
    let best: Pt | null = null;
    let bestScore = Infinity;
    for (const v of vLines) {
      if (!inX(v.at) || !inY((v.from + v.to) / 2)) continue;
      for (const h of hLines) {
        if (!inY(h.at) || !inX((h.from + h.to) / 2)) continue;
        const p = { x: v.at, y: h.at };
        if (!nearEnd(v, p.y) || !nearEnd(h, p.x)) continue;
        const dv = distanceToLine(v, p.y, p.x);
        const dh = distanceToLine(h, p.x, p.y);
        if (dv > maxDistance || dh > maxDistance) continue;
        const score = dv + dh;
        if (score < bestScore) {
          bestScore = score;
          best = p;
        }
      }
    }
    return best;
  });
  const [tl, tr, br, bl] = found;
  const mean = (...values: (number | undefined)[]) => {
    const v = values.filter((x): x is number => x !== undefined);
    return v.length ? v.reduce((a, b) => a + b, 0) / v.length : undefined;
  };
  const left = mean(tl?.x, bl?.x);
  const right = mean(tr?.x, br?.x);
  const top = mean(tl?.y, tr?.y);
  const bottom = mean(bl?.y, br?.y);
  if (
    left === undefined ||
    right === undefined ||
    top === undefined ||
    bottom === undefined
  ) {
    return null;
  }
  const margins = {
    left,
    top,
    right: width - right,
    bottom: height - bottom,
  };
  return validMargins(margins, width, height) ? margins : null;
}

export function detectTrim(geometry: PageGeometry): TrimDetection | null {
  const { segments, width, height } = geometry;
  const border = detectBorder(segments, width, height);
  if (border) return { method: "border", margins: border };
  const marks = detectCropMarks(segments, width, height);
  if (marks) return { method: "cropMarks", margins: marks };
  return null;
}

export interface TrimConsensus {
  method: TrimMethod;
  margins: TrimMargins;
  /** Pages where a border or crop marks were found */
  detectedPages: number[];
  /** Pages searched */
  checkedPages: number[];
  /** Largest difference between a page and the chosen margins */
  spread: number;
}

function median(values: number[]): number {
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

/** Combines the detections of many pages into one set of margins. */
export function trimConsensus(
  detections: { page: number; detection: TrimDetection | null }[],
): TrimConsensus | null {
  const found = detections.filter(
    (d): d is { page: number; detection: TrimDetection } =>
      d.detection !== null,
  );
  if (found.length === 0) return null;
  const borders = found.filter((d) => d.detection.method === "border");
  const method: TrimMethod =
    borders.length * 2 >= found.length ? "border" : "cropMarks";
  const used = found.filter((d) => d.detection.method === method);
  const sides: (keyof TrimMargins)[] = ["top", "right", "bottom", "left"];
  const margins = {} as TrimMargins;
  for (const side of sides) {
    margins[side] = median(used.map((d) => d.detection.margins[side]));
  }
  let spread = 0;
  for (const d of used) {
    for (const side of sides) {
      spread = Math.max(
        spread,
        Math.abs(d.detection.margins[side] - margins[side]),
      );
    }
  }
  return {
    method,
    margins,
    detectedPages: used.map((d) => d.page),
    checkedPages: detections.map((d) => d.page),
    spread,
  };
}

/**
 * Overlap that makes the trim borders of neighbouring pages meet exactly.
 */
export function overlapForTrim(m: TrimMargins): {
  horizontal: number;
  vertical: number;
} {
  return { horizontal: m.left + m.right, vertical: m.top + m.bottom };
}

// ---------------------------------------------------------------------------
// Registration marks
// ---------------------------------------------------------------------------

export type MarkKind = "circle" | "diamond" | "cross";

export interface RegistrationMark {
  x: number;
  y: number;
  size: number;
  /** Sorted kinds found at this spot, e.g. "circle+cross" */
  kind: string;
}

const MARK_MIN = 3;
const MARK_MAX = 60;

function bbox(points: Pt[]) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of points) {
    minX = Math.min(minX, p.x);
    minY = Math.min(minY, p.y);
    maxX = Math.max(maxX, p.x);
    maxY = Math.max(maxY, p.y);
  }
  return { minX, minY, maxX, maxY, w: maxX - minX, h: maxY - minY };
}

function circleMark(sp: Subpath): RegistrationMark | null {
  if (!sp.curved || sp.points.length < 8) return null;
  const first = sp.points[0];
  const last = sp.points[sp.points.length - 1];
  const b = bbox(sp.points);
  const size = Math.max(b.w, b.h);
  if (!sp.closed && Math.hypot(first.x - last.x, first.y - last.y) > size * 0.1)
    return null;
  if (size < MARK_MIN || size > MARK_MAX) return null;
  if (b.h === 0 || b.w / b.h < 0.85 || b.w / b.h > 1.15) return null;
  const cx = (b.minX + b.maxX) / 2;
  const cy = (b.minY + b.maxY) / 2;
  const r = size / 2;
  for (const p of sp.points) {
    if (Math.abs(Math.hypot(p.x - cx, p.y - cy) - r) > r * 0.15) return null;
  }
  return { x: cx, y: cy, size, kind: "circle" };
}

function diamondMark(sp: Subpath): RegistrationMark | null {
  if (sp.curved) return null;
  let pts = sp.points;
  const first = pts[0];
  const last = pts[pts.length - 1];
  if (
    pts.length === 5 &&
    Math.hypot(first.x - last.x, first.y - last.y) < 0.5
  ) {
    pts = pts.slice(0, 4);
  }
  if (pts.length !== 4) return null;
  const b = bbox(pts);
  const size = Math.max(b.w, b.h);
  if (size < MARK_MIN || size > MARK_MAX) return null;
  if (b.h === 0 || b.w / b.h < 0.6 || b.w / b.h > 1.67) return null;
  const cx = (b.minX + b.maxX) / 2;
  const cy = (b.minY + b.maxY) / 2;
  const tol = size * 0.08;
  // Each vertex sits at the middle of one side of the bounding box.
  const onAxis = pts.filter(
    (p) => Math.abs(p.x - cx) <= tol || Math.abs(p.y - cy) <= tol,
  );
  if (onAxis.length !== 4) return null;
  return { x: cx, y: cy, size, kind: "diamond" };
}

function crossMarks(segments: Segment[]): RegistrationMark[] {
  const h = axisLines(segments, true, MARK_MIN, MARK_MAX * 1.5, false);
  const v = axisLines(segments, false, MARK_MIN, MARK_MAX * 1.5, false);
  const marks: RegistrationMark[] = [];
  for (const a of h) {
    const la = a.to - a.from;
    const mx = (a.from + a.to) / 2;
    for (const b of v) {
      const lb = b.to - b.from;
      if (la / lb < 0.5 || la / lb > 2) continue;
      const my = (b.from + b.to) / 2;
      if (Math.abs(b.at - mx) > la * 0.15) continue;
      if (Math.abs(a.at - my) > lb * 0.15) continue;
      marks.push({ x: b.at, y: a.at, size: Math.max(la, lb), kind: "cross" });
    }
  }
  return marks;
}

/**
 * Finds registration targets (circles, diamonds, crosshairs) near the edges
 * of a page. Marks drawn at the same spot are combined, e.g. a circle with a
 * cross in it.
 */
export function detectRegistrationMarks(
  geometry: PageGeometry,
  edgeFraction: number = 0.2,
): RegistrationMark[] {
  const { width, height } = geometry;
  const raw: RegistrationMark[] = [];
  for (const path of geometry.paths) {
    for (const sp of path.subpaths) {
      const m = circleMark(sp) ?? diamondMark(sp);
      if (m) raw.push(m);
    }
  }
  raw.push(...crossMarks(geometry.segments));
  const nearEdge = (m: RegistrationMark) =>
    m.x <= width * edgeFraction ||
    m.x >= width * (1 - edgeFraction) ||
    m.y <= height * edgeFraction ||
    m.y >= height * (1 - edgeFraction);
  const marks: { x: number; y: number; size: number; kinds: Set<string> }[] =
    [];
  for (const m of raw.filter(nearEdge)) {
    const same = marks.find(
      (o) => Math.hypot(o.x - m.x, o.y - m.y) <= Math.max(1.5, o.size * 0.1),
    );
    if (same) {
      same.kinds.add(m.kind);
      same.size = Math.max(same.size, m.size);
    } else {
      marks.push({ x: m.x, y: m.y, size: m.size, kinds: new Set([m.kind]) });
    }
  }
  return marks.map((m) => ({
    x: m.x,
    y: m.y,
    size: m.size,
    kind: Array.from(m.kinds).sort().join("+"),
  }));
}

export interface SeamAlignment {
  a: number;
  b: number;
  side: "right" | "bottom";
  matches: number;
  /** Distance left between matched marks after alignment, in points */
  residual: number;
}

export interface RegistrationResult {
  /** New offsets for pages that were moved (rotation unchanged) */
  offsets: Map<number, TileOffset>;
  seams: SeamAlignment[];
  /** Pairs of neighbouring pages with no matching marks */
  unmatched: { a: number; b: number }[];
}

/**
 * Matches registration marks between neighbouring pages and computes page
 * offsets that bring them together. The first page of each connected group
 * keeps its offset; the others are solved by least squares.
 */
export function alignByRegistration(
  layout: TileLayout,
  marksByPage: Map<number, RegistrationMark[]>,
  tolerance: number = 36,
): RegistrationResult {
  // Marks in layout coordinates with each tile's rotation but no shift.
  const placed = (tile: TilePlacement, m: RegistrationMark) =>
    applyAffine(
      tileMatrix({ ...tile, offset: { ...tile.offset, x: 0, y: 0 } }),
      m,
    );
  const firstTile = new Map<number, TilePlacement>();
  for (const t of layout.tiles) {
    if (t.page > 0 && !firstTile.has(t.page)) firstTile.set(t.page, t);
  }
  const edges: { a: number; b: number; dx: number; dy: number; n: number }[] =
    [];
  const unmatched: { a: number; b: number }[] = [];
  const pairs = neighbourPairs(layout).filter(
    (p) =>
      firstTile.get(p.a.page) === p.a &&
      firstTile.get(p.b.page) === p.b &&
      p.a.page !== p.b.page,
  );
  const sides = new Map<string, "right" | "bottom">();
  for (const { a, b, side } of pairs) {
    const ma = (marksByPage.get(a.page) ?? []).map((m) => ({
      ...placed(a, m),
      kind: m.kind,
    }));
    const mb = (marksByPage.get(b.page) ?? []).map((m) => ({
      ...placed(b, m),
      kind: m.kind,
    }));
    const nearest = (
      p: Pt & { kind: string },
      list: (Pt & { kind: string })[],
    ) => {
      let best = -1;
      let dist = Infinity;
      list.forEach((q, i) => {
        if (q.kind !== p.kind) return;
        const d = Math.hypot(p.x - q.x, p.y - q.y);
        if (d < dist) {
          dist = d;
          best = i;
        }
      });
      return { index: best, dist };
    };
    let dx = 0;
    let dy = 0;
    let n = 0;
    ma.forEach((p, i) => {
      const { index, dist } = nearest(p, mb);
      if (index < 0 || dist > tolerance) return;
      if (nearest(mb[index], ma).index !== i) return;
      dx += p.x - mb[index].x;
      dy += p.y - mb[index].y;
      n++;
    });
    if (n === 0) {
      unmatched.push({ a: a.page, b: b.page });
      continue;
    }
    edges.push({ a: a.page, b: b.page, dx: dx / n, dy: dy / n, n });
    sides.set(`${a.page},${b.page}`, side);
  }

  // Solve o_b - o_a = d for every edge, anchoring the first page of each group.
  const offsets = new Map<number, { x: number; y: number }>();
  const adjacency = new Map<number, typeof edges>();
  for (const e of edges) {
    adjacency.set(e.a, [...(adjacency.get(e.a) ?? []), e]);
    adjacency.set(e.b, [...(adjacency.get(e.b) ?? []), e]);
  }
  const anchors = new Set<number>();
  const order = layout.tiles
    .filter((t) => t.page > 0 && firstTile.get(t.page) === t)
    .map((t) => t.page);
  const visited = new Set<number>();
  for (const page of order) {
    if (visited.has(page) || !adjacency.has(page)) continue;
    anchors.add(page);
    const start = firstTile.get(page)!.offset;
    offsets.set(page, { x: start.x, y: start.y });
    // Initial guess by walking the graph.
    const queue = [page];
    visited.add(page);
    while (queue.length) {
      const p = queue.shift()!;
      const o = offsets.get(p)!;
      for (const e of adjacency.get(p) ?? []) {
        const other = e.a === p ? e.b : e.a;
        if (visited.has(other)) continue;
        visited.add(other);
        const sign = e.a === p ? 1 : -1;
        offsets.set(other, { x: o.x + sign * e.dx, y: o.y + sign * e.dy });
        queue.push(other);
      }
    }
  }
  for (let iteration = 0; iteration < 500; iteration++) {
    let change = 0;
    for (const page of offsets.keys()) {
      if (anchors.has(page)) continue;
      let sx = 0;
      let sy = 0;
      let w = 0;
      for (const e of adjacency.get(page) ?? []) {
        const other = offsets.get(e.a === page ? e.b : e.a)!;
        const sign = e.b === page ? 1 : -1;
        sx += e.n * (other.x + sign * e.dx);
        sy += e.n * (other.y + sign * e.dy);
        w += e.n;
      }
      const next = { x: sx / w, y: sy / w };
      const o = offsets.get(page)!;
      change = Math.max(change, Math.abs(next.x - o.x), Math.abs(next.y - o.y));
      offsets.set(page, next);
    }
    if (change < 1e-6) break;
  }

  const result = new Map<number, TileOffset>();
  for (const [page, o] of offsets) {
    result.set(page, {
      x: o.x,
      y: o.y,
      rotation: firstTile.get(page)!.offset.rotation,
    });
  }
  const seams = edges.map((e) => {
    const oa = offsets.get(e.a)!;
    const ob = offsets.get(e.b)!;
    return {
      a: e.a,
      b: e.b,
      side: sides.get(`${e.a},${e.b}`) ?? "right",
      matches: e.n,
      residual: Math.hypot(ob.x - oa.x - e.dx, ob.y - oa.y - e.dy),
    };
  });
  return { offsets: result, seams, unmatched };
}

// ---------------------------------------------------------------------------
// Seam check
// ---------------------------------------------------------------------------

export type SeamStatus = "ok" | "misaligned" | "unknown";

export interface SeamReport {
  a: number;
  b: number;
  side: "right" | "bottom";
  /** Middle of the seam in layout coordinates, for labels */
  mid: Pt;
  /** Ends of the seam line in layout coordinates */
  from: Pt;
  to: Pt;
  /** Lines that cross the seam on both pages */
  matches: number;
  /** Median distance between where a line leaves one page and enters the next, in points */
  median: number;
  max: number;
  status: SeamStatus;
}

/** Steps bigger than this (0.5 mm) are flagged. */
export const SEAM_TOLERANCE = 72 / 25.4 / 2;
const SEAM_MATCH_DISTANCE = 8;

function crossings(
  segments: Segment[],
  tile: TilePlacement,
  vertical: boolean,
  at: number,
  min: number,
  max: number,
): number[] {
  const m = tileMatrix(tile);
  const inv = invertAffine(m);
  const v = tile.visible;
  const result: number[] = [];
  for (const s of segments) {
    if (!s.stroke) continue;
    let p = applyAffine(m, s.a);
    let q = applyAffine(m, s.b);
    if (!vertical) {
      // Work as if the seam were vertical.
      p = { x: p.y, y: p.x };
      q = { x: q.y, y: q.x };
    }
    const dx = q.x - p.x;
    const dy = q.y - p.y;
    const len = Math.hypot(dx, dy);
    // Skip lines nearly parallel to the seam: where they cross is unstable.
    if (len === 0 || Math.abs(dx) / len < 0.17) continue;
    // Extend slightly so lines that stop exactly at a clipped border count.
    const ext = 1.5 / len;
    const t = (at - p.x) / dx;
    if (t < -ext || t > 1 + ext) continue;
    const y = p.y + t * dy;
    if (y < min || y > max) continue;
    // Only count where the crossing is on the visible part of the page.
    const point = vertical ? { x: at, y } : { x: y, y: at };
    const local = applyAffine(inv, point);
    if (
      local.x < v.x - 2 ||
      local.x > v.x + v.width + 2 ||
      local.y < v.y - 2 ||
      local.y > v.y + v.height + 2
    ) {
      continue;
    }
    if (!result.some((r) => Math.abs(r - y) < 0.3)) result.push(y);
  }
  return result.sort((a, b) => a - b);
}

/**
 * Checks that lines continue across each seam: where a line leaves one page
 * it should enter the next page at the same place.
 */
export function checkSeams(
  layout: TileLayout,
  geometryByPage: Map<number, Pick<PageGeometry, "segments">>,
): SeamReport[] {
  const reports: SeamReport[] = [];
  for (const { a, b, side } of neighbourPairs(layout)) {
    const ga = geometryByPage.get(a.page);
    const gb = geometryByPage.get(b.page);
    if (!ga || !gb) continue;
    const vertical = side === "right";
    const ma = tileMatrix(a);
    const mb = tileMatrix(b);
    const va = a.visible;
    const vb = b.visible;
    // Seam position: between the far edge of a and the near edge of b.
    const aEdge = vertical
      ? [
          applyAffine(ma, { x: va.x + va.width, y: va.y }),
          applyAffine(ma, { x: va.x + va.width, y: va.y + va.height }),
        ]
      : [
          applyAffine(ma, { x: va.x, y: va.y + va.height }),
          applyAffine(ma, { x: va.x + va.width, y: va.y + va.height }),
        ];
    const bEdge = vertical
      ? [
          applyAffine(mb, { x: vb.x, y: vb.y }),
          applyAffine(mb, { x: vb.x, y: vb.y + vb.height }),
        ]
      : [
          applyAffine(mb, { x: vb.x, y: vb.y }),
          applyAffine(mb, { x: vb.x + vb.width, y: vb.y }),
        ];
    const across = (p: Pt) => (vertical ? p.x : p.y);
    const along = (p: Pt) => (vertical ? p.y : p.x);
    const at =
      (across(aEdge[0]) +
        across(aEdge[1]) +
        across(bEdge[0]) +
        across(bEdge[1])) /
      4;
    const min =
      Math.max(
        Math.min(along(aEdge[0]), along(aEdge[1])),
        Math.min(along(bEdge[0]), along(bEdge[1])),
      ) + 3;
    const max =
      Math.min(
        Math.max(along(aEdge[0]), along(aEdge[1])),
        Math.max(along(bEdge[0]), along(bEdge[1])),
      ) - 3;
    const point = (alongValue: number) =>
      vertical ? { x: at, y: alongValue } : { x: alongValue, y: at };
    const ca = crossings(ga.segments, a, vertical, at, min, max);
    const cb = crossings(gb.segments, b, vertical, at, min, max);
    const nearestIndex = (value: number, list: number[]) => {
      let best = -1;
      let dist = Infinity;
      list.forEach((x, i) => {
        const d = Math.abs(x - value);
        if (d < dist) {
          dist = d;
          best = i;
        }
      });
      return { index: best, dist };
    };
    const gaps: number[] = [];
    ca.forEach((y, i) => {
      const { index, dist } = nearestIndex(y, cb);
      if (index < 0 || dist > SEAM_MATCH_DISTANCE) return;
      if (nearestIndex(cb[index], ca).index !== i) return;
      gaps.push(dist);
    });
    const med = gaps.length ? median(gaps) : 0;
    const maxGap = gaps.length ? Math.max(...gaps) : 0;
    reports.push({
      a: a.page,
      b: b.page,
      side,
      mid: point((min + max) / 2),
      from: point(min - 3),
      to: point(max + 3),
      matches: gaps.length,
      median: med,
      max: maxGap,
      status:
        gaps.length === 0
          ? "unknown"
          : med > SEAM_TOLERANCE
            ? "misaligned"
            : "ok",
    });
  }
  return reports;
}
