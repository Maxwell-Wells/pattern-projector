/**
 * Dimension-only pieces (IMP-08): rectangles, strips, circles and circle-skirt
 * rings described by measurements. Geometry is centred on the origin, in pt.
 */
import { Pt, PtLine, ShapeSpec } from "./model";
import { arcPoints } from "./geometry";

export const PT_PER_INCH = 72;
export const PT_PER_CM = 72 / 2.54;

export function toPt(value: number, unit: "in" | "cm"): number {
  return value * (unit === "cm" ? PT_PER_CM : PT_PER_INCH);
}

export function fromPt(pt: number, unit: "in" | "cm"): number {
  return pt / (unit === "cm" ? PT_PER_CM : PT_PER_INCH);
}

export interface ShapeGeometry {
  outline: Pt[];
  holes: Pt[][];
  /** Suggested grainline (piece-local). */
  grainline: PtLine;
  /** Suggested fold line when cut on fold. */
  foldLine: PtLine | null;
}

function rect(w: number, h: number): Pt[] {
  return [
    { x: -w / 2, y: -h / 2 },
    { x: w / 2, y: -h / 2 },
    { x: w / 2, y: h / 2 },
    { x: -w / 2, y: h / 2 },
  ];
}

/**
 * Circle-skirt waist radius from a waist measurement:
 * r = waist / (2π · sweep/360).
 */
export function waistRadius(waist: number, sweep: 360 | 180 | 90): number {
  return waist / (2 * Math.PI * (sweep / 360));
}

export function validateShape(spec: ShapeSpec): boolean {
  const pos = (v: number) => Number.isFinite(v) && v > 0;
  switch (spec.type) {
    case "rectangle":
      return pos(spec.width) && pos(spec.height);
    case "strip":
      return pos(spec.width) && pos(spec.length);
    case "circle":
      return pos(spec.radius);
    case "ring":
      return (
        pos(spec.innerRadius) &&
        pos(spec.length) &&
        [360, 180, 90].includes(spec.sweep)
      );
  }
}

/**
 * Build the outline of a dimension-only piece. Grainline defaults:
 * - rectangle: vertical (along the height)
 * - strip: along the length, or at 45° for bias strips (the strip itself is
 *   laid out horizontally and the grainline is drawn at 45°)
 * - circle / ring: vertical through the centre (centre front on grain)
 */
export function shapeGeometry(spec: ShapeSpec): ShapeGeometry {
  switch (spec.type) {
    case "rectangle": {
      const { width: w, height: h } = spec;
      return {
        outline: rect(w, h),
        holes: [],
        grainline: [
          { x: 0, y: h * 0.3 },
          { x: 0, y: -h * 0.3 },
        ],
        foldLine: [
          { x: -w / 2, y: -h / 2 },
          { x: -w / 2, y: h / 2 },
        ],
      };
    }
    case "strip": {
      const { width: w, length: l, bias } = spec;
      const g = Math.min(l, w) * 0.35;
      return {
        // Strips lie horizontally: length along x.
        outline: rect(l, w),
        holes: [],
        grainline: bias
          ? [
              { x: -g, y: g },
              { x: g, y: -g },
            ]
          : [
              { x: -l * 0.3, y: 0 },
              { x: l * 0.3, y: 0 },
            ],
        foldLine: [
          { x: -l / 2, y: -w / 2 },
          { x: l / 2, y: -w / 2 },
        ],
      };
    }
    case "circle": {
      const r = spec.radius;
      const pts = arcPoints({ x: 0, y: 0 }, r, 0, 360);
      pts.pop();
      return {
        outline: pts,
        holes: [],
        grainline: [
          { x: 0, y: r * 0.6 },
          { x: 0, y: -r * 0.6 },
        ],
        foldLine: [
          { x: 0, y: -r },
          { x: 0, y: r },
        ],
      };
    }
    case "ring": {
      const { innerRadius: ri, length, sweep } = spec;
      const ro = ri + length;
      const c = { x: 0, y: 0 };
      const mid = (ri + ro) / 2;
      if (sweep === 360) {
        const outer = arcPoints(c, ro, 0, 360);
        outer.pop();
        const inner = arcPoints(c, ri, 0, 360);
        inner.pop();
        return {
          outline: outer,
          holes: [inner.reverse()],
          grainline: [
            { x: 0, y: mid + length * 0.3 },
            { x: 0, y: mid - length * 0.3 },
          ],
          foldLine: null,
        };
      }
      // Half circle: arc from 0° to 180° (opening downwards on screen = hem
      // at the bottom). Quarter: 45° to 135°... we use symmetric sweeps around
      // the downward direction (90°) so centre front is vertical.
      const start = 90 - sweep / 2;
      const end = 90 + sweep / 2;
      const outer = arcPoints(c, ro, start, end);
      const inner = arcPoints(c, ri, end, start);
      const outline = [...outer, ...inner];
      // Re-centre on the bounding box so the anchor sits mid-piece.
      const ys = outline.map((p) => p.y);
      const xs = outline.map((p) => p.x);
      const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
      const cy = (Math.min(...ys) + Math.max(...ys)) / 2;
      const shift = (p: Pt) => ({ x: p.x - cx, y: p.y - cy });
      const rad = (d: number) => (d * Math.PI) / 180;
      const edge = (deg: number): PtLine => [
        shift({ x: ri * Math.cos(rad(deg)), y: ri * Math.sin(rad(deg)) }),
        shift({ x: ro * Math.cos(rad(deg)), y: ro * Math.sin(rad(deg)) }),
      ];
      return {
        outline: outline.map(shift),
        holes: [],
        grainline: [
          shift({ x: 0, y: mid - length * 0.3 }),
          shift({ x: 0, y: mid + length * 0.3 }),
        ].reverse() as PtLine,
        // A half/quarter circle is often cut with one straight edge on fold.
        foldLine: edge(start),
      };
    }
  }
}

/** Human-readable dimensions for labels and the cutting list. */
export function describeShape(spec: ShapeSpec, unit: "in" | "cm"): string {
  const f = (v: number) => {
    const n = fromPt(v, unit);
    return `${Number(n.toFixed(unit === "cm" ? 1 : 2))}${unit === "cm" ? " cm" : '"'}`;
  };
  switch (spec.type) {
    case "rectangle":
      return `${f(spec.width)} × ${f(spec.height)}`;
    case "strip":
      return `${f(spec.width)} × ${f(spec.length)}${spec.bias ? " bias" : ""}`;
    case "circle":
      return `r ${f(spec.radius)}`;
    case "ring":
      return `${spec.sweep}° r ${f(spec.innerRadius)} + ${f(spec.length)}`;
  }
}
