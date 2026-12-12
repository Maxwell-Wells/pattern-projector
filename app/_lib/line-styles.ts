/**
 * Line styles in a pattern: the distinct stroke colour, width and dash
 * combinations used, so that sizes drawn on one layer can be told apart.
 *
 * The PDF side walks a pdf.js operator list (`page.getOperatorList()`),
 * tracking the graphics state, and records every stroked or filled subpath in
 * page space. The same walk gives style counts, hit-testing geometry and the
 * candidate squares used by the scale check.
 */

/** pdf.js operator codes used here (stable across pdf.js 3.x). */
export const PDF_OPS = {
  setLineWidth: 2,
  setDash: 6,
  setGState: 9,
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
  setStrokeColorN: 53,
  setStrokeRGBColor: 58,
  paintFormXObjectBegin: 74,
  paintFormXObjectEnd: 75,
  constructPath: 91,
} as const;

export const PATTERN_COLOR = "pattern";

export type Matrix6 = [number, number, number, number, number, number];

export interface LineStyle {
  key: string;
  /** "#rrggbb", or "pattern" for pattern/gradient strokes. */
  color: string;
  /** Line width in the file's user units (PDF points, SVG user units). */
  width: number;
  /** Normalised dash array (even length), empty for solid lines. */
  dash: number[];
  /** Number of stroke operations (PDF) or elements (SVG) using this style. */
  count: number;
}

export interface Subpath {
  /** Flat [x0, y0, x1, y1, ...] in page space (PDF user space, y up). */
  pts: number[];
  closed: boolean;
  stroked: boolean;
  filled: boolean;
  /** Stroke style key when stroked. */
  styleKey: string | null;
  /** [minX, minY, maxX, maxY] */
  bbox: [number, number, number, number];
}

export interface PageGeometry {
  styles: LineStyle[];
  subpaths: Subpath[];
}

const IDENTITY: Matrix6 = [1, 0, 0, 1, 0, 0];

function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}

/** Canvas `setLineDash` repeats odd-length arrays; do the same so keys match. */
export function normalizeDash(dash: ArrayLike<number> | null | undefined) {
  const d = Array.from(dash ?? [], Number).filter((n) => Number.isFinite(n));
  if (d.length === 0 || d.every((n) => n === 0) || d.some((n) => n < 0)) {
    return [];
  }
  return d.length % 2 === 1 ? [...d, ...d] : d;
}

/**
 * Identifies a stroke style. Width 0 (hairline) is drawn by pdf.js as 1, so it
 * is keyed as 1 to match what the renderer sees.
 */
export function styleKey(
  color: string,
  width: number,
  dash: ArrayLike<number>,
): string {
  const w = round3(width || 1);
  const d = normalizeDash(dash).map(round3);
  return `${color.toLowerCase()}|${w}|${d.join(",")}`;
}

export function parseStyleKey(key: string): {
  color: string;
  width: number;
  dash: number[];
} {
  const [color, width, dash] = key.split("|");
  return {
    color,
    width: Number(width),
    dash: dash ? dash.split(",").map(Number) : [],
  };
}

export function toHex(r: number, g: number, b: number): string {
  const h = (n: number) =>
    Math.max(0, Math.min(255, Math.round(n)))
      .toString(16)
      .padStart(2, "0");
  return `#${h(r)}${h(g)}${h(b)}`;
}

/** Parses "#rgb", "#rrggbb" or "rgb(r, g, b)" to "#rrggbb", else null. */
export function normalizeColor(color: string | null | undefined) {
  if (!color) return null;
  const c = color.trim().toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(c)) return c;
  if (/^#[0-9a-f]{3}$/.test(c)) {
    return `#${c[1]}${c[1]}${c[2]}${c[2]}${c[3]}${c[3]}`;
  }
  const m = c.match(/^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/);
  if (m) return toHex(Number(m[1]), Number(m[2]), Number(m[3]));
  return null;
}

function colorFromArgs(args: any): string {
  if (typeof args?.[0] === "string") {
    return normalizeColor(args[0]) ?? "#000000";
  }
  return toHex(args[0], args[1], args[2]);
}

/** m1 x m2, as pdf.js Util.transform: m2 is applied to points first. */
export function multiply(m1: Matrix6, m2: Matrix6): Matrix6 {
  return [
    m1[0] * m2[0] + m1[2] * m2[1],
    m1[1] * m2[0] + m1[3] * m2[1],
    m1[0] * m2[2] + m1[2] * m2[3],
    m1[1] * m2[2] + m1[3] * m2[3],
    m1[0] * m2[4] + m1[2] * m2[5] + m1[4],
    m1[1] * m2[4] + m1[3] * m2[5] + m1[5],
  ];
}

function apply(m: Matrix6, x: number, y: number): [number, number] {
  return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
}

const CURVE_STEPS = 8;

function addBezier(
  out: number[],
  m: Matrix6,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  x3: number,
  y3: number,
) {
  for (let i = 1; i <= CURVE_STEPS; i++) {
    const t = i / CURVE_STEPS;
    const u = 1 - t;
    const x =
      u * u * u * x0 + 3 * u * u * t * x1 + 3 * u * t * t * x2 + t * t * t * x3;
    const y =
      u * u * u * y0 + 3 * u * u * t * y1 + 3 * u * t * t * y2 + t * t * t * y3;
    out.push(...apply(m, x, y));
  }
}

interface GState {
  ctm: Matrix6;
  lineWidth: number;
  dash: number[];
  color: string;
}

interface PendingSubpath {
  pts: number[];
  closed: boolean;
}

function bboxOf(pts: number[]): [number, number, number, number] {
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;
  for (let i = 0; i < pts.length; i += 2) {
    minX = Math.min(minX, pts[i]);
    maxX = Math.max(maxX, pts[i]);
    minY = Math.min(minY, pts[i + 1]);
    maxY = Math.max(maxY, pts[i + 1]);
  }
  return [minX, minY, maxX, maxY];
}

/**
 * Walks a pdf.js operator list and returns the stroke styles in use (with
 * counts) and every painted subpath in page space.
 */
export function extractPageGeometry(opList: {
  fnArray: ArrayLike<number>;
  argsArray: ArrayLike<any>;
}): PageGeometry {
  const { fnArray, argsArray } = opList;
  let state: GState = {
    ctm: IDENTITY,
    lineWidth: 1,
    dash: [],
    color: "#000000",
  };
  const stack: GState[] = [];
  const styles = new Map<string, LineStyle>();
  const subpaths: Subpath[] = [];
  let pending: PendingSubpath[] = [];
  let cur: PendingSubpath | null = null;
  // Current point and subpath start, in user space.
  let cx = 0,
    cy = 0,
    sx = 0,
    sy = 0;

  function startSubpath(x: number, y: number) {
    cur = { pts: apply(state.ctm, x, y), closed: false };
    pending.push(cur);
  }

  function paint(stroked: boolean, filled: boolean, close: boolean) {
    if (close && cur) cur.closed = true;
    let key: string | null = null;
    if (stroked) {
      key = styleKey(state.color, state.lineWidth, state.dash);
      const existing = styles.get(key);
      if (existing) {
        existing.count++;
      } else {
        styles.set(key, {
          key,
          color: state.color,
          width: state.lineWidth,
          dash: normalizeDash(state.dash),
          count: 1,
        });
      }
    }
    for (const p of pending) {
      if (p.pts.length < 4) continue;
      subpaths.push({
        pts: p.pts,
        closed: p.closed,
        stroked,
        filled,
        styleKey: key,
        bbox: bboxOf(p.pts),
      });
    }
    pending = [];
    cur = null;
  }

  for (let i = 0; i < fnArray.length; i++) {
    const fn = fnArray[i];
    const args = argsArray[i];
    switch (fn) {
      case PDF_OPS.save:
        stack.push({ ...state });
        break;
      case PDF_OPS.restore:
        state = stack.pop() ?? state;
        break;
      case PDF_OPS.transform:
        state.ctm = multiply(state.ctm, args as Matrix6);
        break;
      case PDF_OPS.paintFormXObjectBegin:
        stack.push({ ...state });
        if (Array.isArray(args?.[0]) && args[0].length === 6) {
          state.ctm = multiply(state.ctm, args[0] as Matrix6);
        }
        break;
      case PDF_OPS.paintFormXObjectEnd:
        state = stack.pop() ?? state;
        break;
      case PDF_OPS.setLineWidth:
        state.lineWidth = Number(args[0]);
        break;
      case PDF_OPS.setDash:
        state.dash = Array.from(args[0] ?? [], Number);
        break;
      case PDF_OPS.setGState:
        for (const [k, v] of args[0] ?? []) {
          if (k === "LW") state.lineWidth = Number(v);
          if (k === "D") state.dash = Array.from(v?.[0] ?? [], Number);
        }
        break;
      case PDF_OPS.setStrokeRGBColor:
        state.color = colorFromArgs(args);
        break;
      case PDF_OPS.setStrokeColorN:
        state.color = PATTERN_COLOR;
        break;
      case PDF_OPS.constructPath: {
        const ops: ArrayLike<number> = args[0];
        const a: ArrayLike<number> = args[1];
        let j = 0;
        for (let k = 0; k < ops.length; k++) {
          switch (ops[k]) {
            case PDF_OPS.rectangle: {
              const x = a[j++],
                y = a[j++],
                w = a[j++],
                h = a[j++];
              startSubpath(x, y);
              cur!.pts.push(
                ...apply(state.ctm, x + w, y),
                ...apply(state.ctm, x + w, y + h),
                ...apply(state.ctm, x, y + h),
              );
              cur!.closed = true;
              cx = sx = x;
              cy = sy = y;
              cur = null;
              break;
            }
            case PDF_OPS.moveTo:
              cx = a[j++];
              cy = a[j++];
              sx = cx;
              sy = cy;
              startSubpath(cx, cy);
              break;
            case PDF_OPS.lineTo: {
              const nx = a[j++];
              const ny = a[j++];
              if (!cur) startSubpath(cx, cy);
              cur!.pts.push(...apply(state.ctm, nx, ny));
              cx = nx;
              cy = ny;
              break;
            }
            case PDF_OPS.curveTo: {
              if (!cur) startSubpath(cx, cy);
              const [x1, y1, x2, y2, x3, y3] = [
                a[j],
                a[j + 1],
                a[j + 2],
                a[j + 3],
                a[j + 4],
                a[j + 5],
              ];
              addBezier(cur!.pts, state.ctm, cx, cy, x1, y1, x2, y2, x3, y3);
              cx = x3;
              cy = y3;
              j += 6;
              break;
            }
            case PDF_OPS.curveTo2: {
              if (!cur) startSubpath(cx, cy);
              const [x2, y2, x3, y3] = [a[j], a[j + 1], a[j + 2], a[j + 3]];
              addBezier(cur!.pts, state.ctm, cx, cy, cx, cy, x2, y2, x3, y3);
              cx = x3;
              cy = y3;
              j += 4;
              break;
            }
            case PDF_OPS.curveTo3: {
              if (!cur) startSubpath(cx, cy);
              const [x1, y1, x3, y3] = [a[j], a[j + 1], a[j + 2], a[j + 3]];
              addBezier(cur!.pts, state.ctm, cx, cy, x1, y1, x3, y3, x3, y3);
              cx = x3;
              cy = y3;
              j += 4;
              break;
            }
            case PDF_OPS.closePath:
              if (cur) (cur as PendingSubpath).closed = true;
              cur = null;
              cx = sx;
              cy = sy;
              break;
          }
        }
        break;
      }
      case PDF_OPS.closePath:
        if (cur) (cur as PendingSubpath).closed = true;
        break;
      case PDF_OPS.stroke:
        paint(true, false, false);
        break;
      case PDF_OPS.closeStroke:
        paint(true, false, true);
        break;
      case PDF_OPS.fill:
      case PDF_OPS.eoFill:
        paint(false, true, false);
        break;
      case PDF_OPS.fillStroke:
      case PDF_OPS.eoFillStroke:
        paint(true, true, false);
        break;
      case PDF_OPS.closeFillStroke:
      case PDF_OPS.closeEOFillStroke:
        paint(true, true, true);
        break;
      case PDF_OPS.endPath:
        pending = [];
        cur = null;
        break;
    }
  }

  return { styles: Array.from(styles.values()), subpaths };
}

/** Merges style lists (e.g. from several pages), summing counts. */
export function mergeStyles(lists: LineStyle[][]): LineStyle[] {
  const merged = new Map<string, LineStyle>();
  for (const list of lists) {
    for (const s of list) {
      const existing = merged.get(s.key);
      if (existing) existing.count += s.count;
      else merged.set(s.key, { ...s, dash: [...s.dash] });
    }
  }
  return Array.from(merged.values()).sort((a, b) => b.count - a.count);
}

export function distToSegment(
  px: number,
  py: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
): number {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const len2 = dx * dx + dy * dy;
  let t = len2 === 0 ? 0 : ((px - x0) * dx + (py - y0) * dy) / len2;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (x0 + t * dx), py - (y0 + t * dy));
}

/**
 * Finds the stroke style of the stroked subpath nearest to (x, y) in page
 * space, within `tolerance` (also page units). Returns null when none is near.
 */
export function hitTestStyle(
  subpaths: Subpath[],
  x: number,
  y: number,
  tolerance: number,
): string | null {
  let best: string | null = null;
  let bestDist = tolerance;
  for (const s of subpaths) {
    if (!s.stroked || !s.styleKey) continue;
    const [minX, minY, maxX, maxY] = s.bbox;
    if (
      x < minX - bestDist ||
      x > maxX + bestDist ||
      y < minY - bestDist ||
      y > maxY + bestDist
    ) {
      continue;
    }
    const p = s.pts;
    const n = p.length;
    const segments = s.closed ? n : n - 2;
    for (let i = 0; i < segments; i += 2) {
      const j = (i + 2) % n;
      const d = distToSegment(x, y, p[i], p[i + 1], p[j], p[j + 1]);
      if (d <= bestDist) {
        bestDist = d;
        best = s.styleKey;
      }
    }
  }
  return best;
}

/** Human readable dash description, e.g. "dashed", "dotted", "dash-dot". */
export type DashKind = "solid" | "dotted" | "dashDot" | "dashed";

export function dashKind(dash: number[], width: number): DashKind {
  if (dash.length === 0) return "solid";
  const w = width || 1;
  const short = (n: number) => n <= Math.max(w * 1.5, 1.5);
  const marks = dash.filter((_, i) => i % 2 === 0);
  if (marks.every(short)) return "dotted";
  if (marks.some(short)) return "dashDot";
  return "dashed";
}
