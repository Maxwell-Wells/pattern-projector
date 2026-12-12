import { aamaCategory } from "./aama";
import type { DxfBlock, DxfDocument, Insert } from "./dxf";
import {
  CadCategory,
  CadParseResult,
  CadShape,
  CadUnits,
  CadWarning,
  ParsedPiece,
  PathSegment,
  PathShape,
  Vec,
} from "./types";

/** Affine transform: x' = a x + c y + e, y' = b x + d y + f. */
interface Matrix {
  a: number;
  b: number;
  c: number;
  d: number;
  e: number;
  f: number;
}

const IDENTITY: Matrix = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };

function multiply(m: Matrix, n: Matrix): Matrix {
  // m after n
  return {
    a: m.a * n.a + m.c * n.b,
    b: m.b * n.a + m.d * n.b,
    c: m.a * n.c + m.c * n.d,
    d: m.b * n.c + m.d * n.d,
    e: m.a * n.e + m.c * n.f + m.e,
    f: m.b * n.e + m.d * n.f + m.f,
  };
}

function apply(m: Matrix, p: Vec): Vec {
  return { x: m.a * p.x + m.c * p.y + m.e, y: m.b * p.x + m.d * p.y + m.f };
}

function insertMatrix(ins: Insert, base: Vec): Matrix {
  const r = (ins.rotation * Math.PI) / 180;
  const cos = Math.cos(r);
  const sin = Math.sin(r);
  const place: Matrix = {
    a: cos * ins.sx,
    b: sin * ins.sx,
    c: -sin * ins.sy,
    d: cos * ins.sy,
    e: ins.at.x,
    f: ins.at.y,
  };
  return multiply(place, { ...IDENTITY, e: -base.x, f: -base.y });
}

function transformShape(s: CadShape, m: Matrix): CadShape {
  const det = m.a * m.d - m.b * m.c;
  const scale = Math.sqrt(Math.abs(det));
  const flips = det < 0;
  switch (s.kind) {
    case "path":
      return {
        ...s,
        start: apply(m, s.start),
        segments: s.segments.map(
          (seg): PathSegment =>
            seg.type === "line"
              ? { type: "line", to: apply(m, seg.to) }
              : {
                  type: "arc",
                  to: apply(m, seg.to),
                  r: seg.r * scale,
                  largeArc: seg.largeArc,
                  ccw: flips ? !seg.ccw : seg.ccw,
                },
        ),
      };
    case "circle":
      return { ...s, center: apply(m, s.center), r: s.r * scale };
    case "text": {
      const rad = (s.rotation * Math.PI) / 180;
      const dx = m.a * Math.cos(rad) + m.c * Math.sin(rad);
      const dy = m.b * Math.cos(rad) + m.d * Math.sin(rad);
      return {
        ...s,
        at: apply(m, s.at),
        height: s.height * scale,
        rotation: (Math.atan2(dy, dx) * 180) / Math.PI,
      };
    }
    case "point": {
      if (s.angle === undefined) return { ...s, at: apply(m, s.at) };
      const rad = (s.angle * Math.PI) / 180;
      const dx = m.a * Math.cos(rad) + m.c * Math.sin(rad);
      const dy = m.b * Math.cos(rad) + m.d * Math.sin(rad);
      return {
        ...s,
        at: apply(m, s.at),
        angle: (Math.atan2(dy, dx) * 180) / Math.PI,
      };
    }
  }
}

/** Centre of an arc that runs from `from` to `seg.to` (Y-up coordinates). */
function arcCenter(from: Vec, seg: Extract<PathSegment, { type: "arc" }>): Vec {
  const dx = seg.to.x - from.x;
  const dy = seg.to.y - from.y;
  const chord = Math.hypot(dx, dy);
  if (chord === 0) return from;
  const h = Math.sqrt(Math.max(0, seg.r * seg.r - (chord / 2) ** 2));
  const sign = seg.ccw !== seg.largeArc ? 1 : -1;
  return {
    x: from.x + dx / 2 + (-dy / chord) * h * sign,
    y: from.y + dy / 2 + (dx / chord) * h * sign,
  };
}

/** The path as a polyline, with arcs sampled finely enough for a projector. */
export function flattenPath(path: PathShape): Vec[] {
  const out: Vec[] = [path.start];
  let from = path.start;
  for (const seg of path.segments) {
    if (seg.type === "arc") {
      const c = arcCenter(from, seg);
      const a1 = Math.atan2(from.y - c.y, from.x - c.x);
      let a2 = Math.atan2(seg.to.y - c.y, seg.to.x - c.x);
      let sweep = seg.ccw ? a2 - a1 : a1 - a2;
      sweep = ((sweep % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
      if (sweep === 0 && seg.largeArc) sweep = 2 * Math.PI;
      const steps = Math.max(2, Math.ceil((sweep * 180) / Math.PI / 3));
      for (let i = 1; i < steps; i++) {
        const a = a1 + ((seg.ccw ? 1 : -1) * (sweep * i)) / steps;
        out.push({
          x: c.x + seg.r * Math.cos(a),
          y: c.y + seg.r * Math.sin(a),
        });
      }
      a2 = 0;
    }
    out.push(seg.to);
    from = seg.to;
  }
  if (path.closed && out.length > 1) {
    const first = out[0];
    const last = out[out.length - 1];
    if (first.x !== last.x || first.y !== last.y) out.push(first);
  }
  return out;
}

const MAX_DEPTH = 8;

function expand(
  doc: DxfDocument,
  warn: (key: string, v?: Record<string, string | number>) => void,
): CadShape[] {
  const blocks = new Map<string, DxfBlock>(doc.blocks.map((b) => [b.name, b]));
  const pieceIndex = new Map<string, number>(
    doc.pieceBlocks.map((name, i) => [name, i]),
  );
  const instanceCount = new Map<string, number>();
  const out: CadShape[] = [];

  const place = (ins: Insert, parent: Matrix, depth: number) => {
    const cat = aamaCategory(ins.layer);
    if (cat === CadCategory.Notch || cat === CadCategory.DrillHole) {
      // A symbol block (a notch or hole marker): only its position matters.
      const p = apply(parent, ins.at);
      out.push({ kind: "point", layer: ins.layer, at: p, angle: ins.rotation });
      return;
    }
    const block = blocks.get(ins.name);
    if (!block) {
      warn("blockMissing", { name: ins.name });
      return;
    }
    if (depth >= MAX_DEPTH) {
      warn("blockTooDeep", { name: ins.name });
      return;
    }
    const m = multiply(parent, insertMatrix(ins, block.base));
    const idx = pieceIndex.get(block.name);
    let instance = 0;
    if (idx !== undefined) {
      instance = instanceCount.get(block.name) ?? 0;
      instanceCount.set(block.name, instance + 1);
    }
    for (const s of block.shapes) {
      const t = transformShape(s, m);
      if (idx !== undefined) {
        t.pieceIndex = idx;
        t.instance = instance;
      }
      out.push(t);
    }
    for (const child of block.inserts) place(child, m, depth + 1);
  };

  for (const s of doc.shapes) out.push(s);
  for (const ins of doc.inserts) place(ins, IDENTITY, 0);

  if (doc.shapes.length === 0 && doc.inserts.length === 0) {
    // No ENTITIES: show the piece blocks where they are drawn.
    let any = false;
    for (const block of doc.blocks) {
      if (block.name.startsWith("*")) continue;
      const idx = pieceIndex.get(block.name);
      if (idx === undefined) continue;
      any = true;
      for (const s of block.shapes)
        out.push({ ...s, pieceIndex: idx, instance: 0 });
    }
    if (any) warn("blocksNotInserted");
  }
  return out;
}

function categoryOf(shape: CadShape, isAama: boolean): CadCategory {
  if (shape.kind === "text") return CadCategory.Text;
  const cat = aamaCategory(shape.layer);
  if (cat !== CadCategory.Other) return isAama ? cat : CadCategory.Other;
  return CadCategory.Other;
}

interface Group {
  id: string;
  label: string;
  items: string[];
}

const GROUPS: [CadCategory, string, string][] = [
  [CadCategory.Cut, "cut-line", "Cut line"],
  [CadCategory.Sew, "sew-line", "Sew line"],
  [CadCategory.Grainline, "grainline", "Grainline"],
  [CadCategory.Notch, "notches", "Notches"],
  [CadCategory.DrillHole, "drill-holes", "Drill holes"],
  [CadCategory.Internal, "internal", "Internal"],
  [CadCategory.Text, "text", "Text"],
];

function groupFor(cat: CadCategory): CadCategory {
  switch (cat) {
    case CadCategory.Mirror:
    case CadCategory.Reference:
      return CadCategory.Internal;
    default:
      return cat;
  }
}

const NOT_DRAWN = new Set([
  CadCategory.ConstructionPoint,
  CadCategory.Validation,
]);

const f = (n: number) => String(Math.round(n * 1000) / 1000);
const escapeXml = (s: string) =>
  s.replace(/[<>&"']/g, (c) => `&#${c.charCodeAt(0)};`);

function pathData(path: PathShape, P: (v: Vec) => Vec): string {
  const s = P(path.start);
  let d = `M${f(s.x)} ${f(s.y)}`;
  for (const seg of path.segments) {
    const to = P(seg.to);
    d +=
      seg.type === "line"
        ? `L${f(to.x)} ${f(to.y)}`
        : `A${f(seg.r)} ${f(seg.r)} 0 ${seg.largeArc ? 1 : 0} ${seg.ccw ? 1 : 0} ${f(to.x)} ${f(to.y)}`;
  }
  return path.closed ? d + "Z" : d;
}

function pointInPolygon(p: Vec, poly: Vec[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i];
    const b = poly[j];
    if (
      a.y > p.y !== b.y > p.y &&
      p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x
    ) {
      inside = !inside;
    }
  }
  return inside;
}

/** Nearest point on a polyline, and the unit tangent there. */
function nearestOnPolyline(
  p: Vec,
  poly: Vec[],
): { at: Vec; tangent: Vec; dist: number } | null {
  let best: { at: Vec; tangent: Vec; dist: number } | null = null;
  for (let i = 1; i < poly.length; i++) {
    const a = poly[i - 1];
    const b = poly[i];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len2 = dx * dx + dy * dy;
    if (len2 === 0) continue;
    const t = Math.max(
      0,
      Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2),
    );
    const at = { x: a.x + dx * t, y: a.y + dy * t };
    const dist = Math.hypot(p.x - at.x, p.y - at.y);
    if (!best || dist < best.dist) {
      const len = Math.sqrt(len2);
      best = { at, tangent: { x: dx / len, y: dy / len }, dist };
    }
  }
  return best;
}

export const NOTCH_LENGTH_MM = 5;
export const DRILL_RADIUS_MM = 1.5;
const MARGIN_MM = 2;

export interface CadDrawing {
  /** SVG markup at true size: width/height in mm, user units are mm. */
  svg: string;
  widthMm: number;
  heightMm: number;
  pieces: ParsedPiece[];
  units: CadUnits;
  format: CadParseResult["format"];
  annotations: Record<string, string>;
  warnings: CadWarning[];
}

function isDocument(p: CadParseResult): p is DxfDocument {
  return "blocks" in p;
}

/**
 * Draws a parsed file as an SVG at true physical size.
 * `units.mmPerUnit` converts file units to millimetres.
 */
export function buildCadDrawing(
  parsed: CadParseResult | DxfDocument,
  units: CadUnits,
): CadDrawing {
  const warnings: CadWarning[] = [...parsed.warnings];
  const warned = new Set<string>();
  const warn = (key: string, values?: Record<string, string | number>) => {
    const id = key + JSON.stringify(values ?? {});
    if (warned.has(id)) return;
    warned.add(id);
    warnings.push({ key, values });
  };

  const raw = isDocument(parsed) ? expand(parsed, warn) : parsed.shapes;
  const isAama = parsed.format === "aama";
  const hidden = new Set(parsed.hiddenLayers);
  const mm: Matrix = {
    ...IDENTITY,
    a: units.mmPerUnit,
    d: units.mmPerUnit,
  };
  const shapes = raw
    .filter((s) => !hidden.has(s.layer))
    .map((s) => transformShape(s, mm))
    .filter((s) => !NOT_DRAWN.has(categoryOf(s, isAama)));

  // Bounds, in mm, Y up.
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  const grow = (p: Vec, r = 0) => {
    minX = Math.min(minX, p.x - r);
    minY = Math.min(minY, p.y - r);
    maxX = Math.max(maxX, p.x + r);
    maxY = Math.max(maxY, p.y + r);
  };
  for (const s of shapes) {
    if (s.kind === "path") flattenPath(s).forEach((p) => grow(p));
    else if (s.kind === "circle") grow(s.center, s.r);
    else if (s.kind === "point") grow(s.at, NOTCH_LENGTH_MM);
    else grow(s.at, s.height);
  }
  if (!Number.isFinite(minX)) {
    minX = minY = 0;
    maxX = maxY = 1;
  }
  const widthMm = maxX - minX + 2 * MARGIN_MM;
  const heightMm = maxY - minY + 2 * MARGIN_MM;
  const P = (v: Vec): Vec => ({
    x: v.x - minX + MARGIN_MM,
    y: maxY - v.y + MARGIN_MM,
  });

  // Cut lines per piece instance, for orienting notches.
  const cutLines = new Map<string, Vec[]>();
  for (const s of shapes) {
    if (s.kind !== "path" || s.pieceIndex === undefined) continue;
    if (categoryOf(s, isAama) !== CadCategory.Cut) continue;
    const key = `${s.pieceIndex}:${s.instance ?? 0}`;
    const pts = flattenPath({ ...s, closed: true });
    const existing = cutLines.get(key);
    if (!existing || pts.length > existing.length) cutLines.set(key, pts);
  }

  const groups = new Map<string, Group>();
  const add = (label: string, id: string, svg: string) => {
    let g = groups.get(id);
    if (!g) groups.set(id, (g = { id, label, items: [] }));
    g.items.push(svg);
  };
  // Fixed order for the known layers.
  for (const [, id, label] of GROUPS) groups.set(id, { id, label, items: [] });

  const stroke = (w: number, dash?: string, color = "#000") =>
    `fill="none" stroke="${color}" stroke-width="${w}"${dash ? ` stroke-dasharray="${dash}"` : ""} stroke-linecap="round" stroke-linejoin="round"`;

  const ids = new Map<string, string>();
  for (const s of shapes) {
    const cat = groupFor(categoryOf(s, isAama));
    const known = GROUPS.find(([c]) => c === cat);
    let id: string;
    let label: string;
    if (known) {
      id = `layer-${known[1]}`;
      label = known[2];
    } else {
      label = /^Pen \d+$/.test(s.layer) ? s.layer : `Layer ${s.layer}`;
      id =
        ids.get(label) ??
        `layer-${label.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${ids.size}`;
      ids.set(label, id);
    }
    const sid = id.replace(/^layer-/, "");
    const gid = known ? `layer-${sid}` : id;
    const real = known ? known[2] : label;

    if (s.kind === "path") {
      const d = pathData(s, P);
      let attrs: string;
      switch (cat) {
        case CadCategory.Cut:
          attrs = stroke(0.35);
          break;
        case CadCategory.Sew:
          attrs = stroke(0.25, "2 1");
          break;
        case CadCategory.Grainline:
          attrs = stroke(0.35);
          break;
        case CadCategory.Internal:
          attrs = stroke(
            0.25,
            aamaCategory(s.layer) === CadCategory.Mirror ? "6 2 1 2" : "4 1.5",
          );
          break;
        default:
          attrs = stroke(0.3);
      }
      add(real, gid, `<path d="${d}" ${attrs}/>`);
      if (cat === CadCategory.Grainline) {
        const pts = flattenPath(s).map(P);
        const arrow = (tip: Vec, from: Vec) => {
          const len = Math.hypot(tip.x - from.x, tip.y - from.y);
          if (len < 1) return "";
          const ux = (tip.x - from.x) / len;
          const uy = (tip.y - from.y) / len;
          const L = Math.min(5, len / 3);
          const W = L / 3;
          const bx = tip.x - ux * L;
          const by = tip.y - uy * L;
          return `<path d="M${f(tip.x)} ${f(tip.y)}L${f(bx - uy * W)} ${f(by + ux * W)}L${f(bx + uy * W)} ${f(by - ux * W)}Z" fill="#000"/>`;
        };
        if (pts.length >= 2) {
          add(real, gid, arrow(pts[pts.length - 1], pts[pts.length - 2]));
          add(real, gid, arrow(pts[0], pts[1]));
        }
      }
    } else if (s.kind === "circle") {
      const c = P(s.center);
      add(
        real,
        gid,
        `<circle cx="${f(c.x)}" cy="${f(c.y)}" r="${f(s.r)}" ${stroke(0.3)}/>`,
      );
      if (cat === CadCategory.DrillHole) {
        add(real, gid, crosshair(c, s.r));
      }
    } else if (s.kind === "point") {
      const c = P(s.at);
      if (cat === CadCategory.Notch) {
        add(real, gid, notchTick(s, c, cutLines, P));
      } else if (cat === CadCategory.DrillHole) {
        add(
          real,
          gid,
          `<circle cx="${f(c.x)}" cy="${f(c.y)}" r="${DRILL_RADIUS_MM}" ${stroke(0.3)}/>` +
            crosshair(c, DRILL_RADIUS_MM),
        );
      } else if (s.layer.startsWith("Pen ")) {
        add(
          real,
          gid,
          `<circle cx="${f(c.x)}" cy="${f(c.y)}" r="0.2" fill="#000"/>`,
        );
      } else {
        add(real, gid, crosshair(c, 1));
      }
    } else {
      const at = P(s.at);
      const anchor = { start: "start", middle: "middle", end: "end" }[s.hAlign];
      const baseline = {
        baseline: "alphabetic",
        bottom: "text-after-edge",
        middle: "central",
        top: "hanging",
      }[s.vAlign];
      const lines = s.lines
        .map(
          (l, i) =>
            `<tspan x="0" dy="${i === 0 ? 0 : f(s.height * 1.2)}">${escapeXml(l)}</tspan>`,
        )
        .join("");
      add(
        real,
        gid,
        `<text transform="translate(${f(at.x)} ${f(at.y)}) rotate(${f(-s.rotation)})" font-family="sans-serif" font-size="${f(s.height)}" text-anchor="${anchor}" dominant-baseline="${baseline}" fill="#000">${lines}</text>`,
      );
    }
  }

  const body = [...groups.values()]
    .filter((g) => g.items.length > 0)
    .map(
      (g) =>
        `<g id="${g.id}" inkscape:groupmode="layer" inkscape:label="${escapeXml(g.label)}">${g.items.join("")}</g>`,
    )
    .join("\n");
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape" ` +
    `width="${f(widthMm)}mm" height="${f(heightMm)}mm" viewBox="0 0 ${f(widthMm)} ${f(heightMm)}">\n${body}\n</svg>`;

  return {
    svg,
    widthMm,
    heightMm,
    pieces: buildPieces(parsed, shapes, isAama, P),
    units,
    format: parsed.format,
    annotations: parsed.annotations,
    warnings,
  };
}

function crosshair(c: Vec, r: number): string {
  const k = r + 1;
  return `<path d="M${f(c.x - k)} ${f(c.y)}H${f(c.x + k)}M${f(c.x)} ${f(c.y - k)}V${f(c.y + k)}" fill="none" stroke="#000" stroke-width="0.2"/>`;
}

/** A tick from the cut line towards the inside of the piece. */
function notchTick(
  s: Extract<CadShape, { kind: "point" }>,
  c: Vec,
  cutLines: Map<string, Vec[]>,
  P: (v: Vec) => Vec,
): string {
  const style = `fill="none" stroke="#000" stroke-width="0.5" stroke-linecap="butt"`;
  const poly =
    s.pieceIndex !== undefined
      ? cutLines.get(`${s.pieceIndex}:${s.instance ?? 0}`)
      : undefined;
  const near = poly ? nearestOnPolyline(s.at, poly) : null;
  if (near && poly) {
    let n = { x: -near.tangent.y, y: near.tangent.x };
    const probe = {
      x: near.at.x + n.x * 0.5,
      y: near.at.y + n.y * 0.5,
    };
    if (!pointInPolygon(probe, poly)) n = { x: -n.x, y: -n.y };
    const a = P(near.at);
    const b = P({
      x: near.at.x + n.x * NOTCH_LENGTH_MM,
      y: near.at.y + n.y * NOTCH_LENGTH_MM,
    });
    return `<path d="M${f(a.x)} ${f(a.y)}L${f(b.x)} ${f(b.y)}" ${style}/>`;
  }
  if (s.angle !== undefined) {
    const rad = (s.angle * Math.PI) / 180;
    const b = P({
      x: s.at.x + Math.cos(rad) * NOTCH_LENGTH_MM,
      y: s.at.y + Math.sin(rad) * NOTCH_LENGTH_MM,
    });
    return `<path d="M${f(c.x)} ${f(c.y)}L${f(b.x)} ${f(b.y)}" ${style}/>`;
  }
  return crosshair(c, 1.5);
}

function buildPieces(
  parsed: CadParseResult | DxfDocument,
  shapes: CadShape[],
  isAama: boolean,
  P: (v: Vec) => Vec,
): ParsedPiece[] {
  return parsed.pieces.map((piece, index) => {
    const mine = shapes.filter(
      (s) => s.pieceIndex === index && (s.instance ?? 0) === 0,
    );
    let boundary: Vec[] | null = null;
    let grainline: [Vec, Vec] | null = null;
    const notches: Vec[] = [];
    const drillHoles: Vec[] = [];
    const all: Vec[] = [];
    for (const s of mine) {
      const cat = categoryOf(s, isAama);
      if (s.kind === "path") {
        const pts = flattenPath(s).map(P);
        if (cat === CadCategory.Cut && !boundary) boundary = pts;
        if (cat === CadCategory.Grainline && !grainline && pts.length >= 2) {
          grainline = [pts[0], pts[pts.length - 1]];
        }
        if (cat !== CadCategory.Text) all.push(...pts);
      } else if (s.kind === "point") {
        if (cat === CadCategory.Notch) notches.push(P(s.at));
        if (cat === CadCategory.DrillHole) drillHoles.push(P(s.at));
      } else if (s.kind === "circle" && cat === CadCategory.DrillHole) {
        drillHoles.push(P(s.center));
      }
    }
    const pts = boundary ?? all;
    let bounds: ParsedPiece["bounds"] = null;
    if (pts.length > 0) {
      const xs = pts.map((p) => p.x);
      const ys = pts.map((p) => p.y);
      const x = Math.min(...xs);
      const y = Math.min(...ys);
      bounds = {
        x,
        y,
        width: Math.max(...xs) - x,
        height: Math.max(...ys) - y,
      };
    }
    return { ...piece, bounds, boundary, grainline, notches, drillHoles };
  });
}
