import { aamaCategory, aamaUnitsMm, parseAnnotation, pieceField } from "./aama";
import {
  CadParseResult,
  CadShape,
  CadUnits,
  CadWarning,
  PathSegment,
  PathShape,
  TextShape,
  Vec,
} from "./types";

/** A DXF group: a numeric code and its value, as text. */
interface Group {
  code: number;
  value: string;
}

/** An entity: its type (group 0) and the groups that follow. */
interface Entity {
  type: string;
  groups: Group[];
}

/** Millimetres per drawing unit for $INSUNITS values. */
export const INSUNITS_MM: Record<number, number> = {
  1: 25.4, // inches
  2: 304.8, // feet
  4: 1, // millimetres
  5: 10, // centimetres
  6: 1000, // metres
  9: 0.0254, // mils
  10: 914.4, // yards
  13: 0.001, // microns
  14: 100, // decimetres
};

export function tokenize(text: string): Group[] {
  const lines = text.replace(/^﻿/, "").split(/\r\n|\r|\n/);
  const groups: Group[] = [];
  for (let i = 0; i + 1 < lines.length; i += 2) {
    const code = Number(lines[i].trim());
    if (!Number.isInteger(code)) {
      // Lost sync (e.g. a stray blank line): skip one line and try again.
      i -= 1;
      continue;
    }
    groups.push({ code, value: lines[i + 1].replace(/\s+$/, "") });
  }
  return groups;
}

export function isDxf(text: string): boolean {
  return /^\s*0\s*\r?\n\s*SECTION\s*\r?\n/.test(text.slice(0, 200));
}

/** Splits the group stream into sections of entities. */
function readSections(groups: Group[]): Map<string, Entity[]> {
  const sections = new Map<string, Entity[]>();
  let current: Entity[] | null = null;
  let entity: Entity | null = null;
  for (let i = 0; i < groups.length; i++) {
    const g = groups[i];
    if (g.code === 0) {
      const type = g.value.trim().toUpperCase();
      if (type === "SECTION") {
        const name =
          groups[i + 1]?.code === 2 ? groups[i + 1].value.trim() : "";
        current = [];
        sections.set(name.toUpperCase(), current);
        i += 1;
        entity = null;
      } else if (type === "ENDSEC") {
        current = null;
        entity = null;
      } else if (type === "EOF") {
        break;
      } else if (current) {
        entity = { type, groups: [] };
        current.push(entity);
      }
    } else if (entity) {
      entity.groups.push(g);
    } else if (current) {
      // HEADER: groups outside any entity.
      current.push({ type: "", groups: [g] });
    }
  }
  return sections;
}

function num(e: Entity, code: number, fallback = 0): number {
  const g = e.groups.find((x) => x.code === code);
  if (!g) return fallback;
  const n = parseFloat(g.value);
  return Number.isFinite(n) ? n : fallback;
}

function str(e: Entity, code: number): string | null {
  return e.groups.find((x) => x.code === code)?.value ?? null;
}

function layerOf(e: Entity): string {
  return (str(e, 8) ?? "0").trim();
}

function readHeader(entities: Entity[]): Map<string, number> {
  const vars = new Map<string, number>();
  const groups = entities.flatMap((e) => e.groups);
  for (let i = 0; i < groups.length; i++) {
    if (groups[i].code === 9 && groups[i + 1]) {
      const n = parseFloat(groups[i + 1].value);
      if (Number.isFinite(n)) vars.set(groups[i].value.trim(), n);
    }
  }
  return vars;
}

function bulgeSegment(from: Vec, to: Vec, bulge: number): PathSegment {
  const chord = Math.hypot(to.x - from.x, to.y - from.y);
  if (bulge === 0 || chord === 0) return { type: "line", to };
  const theta = 4 * Math.atan(Math.abs(bulge));
  return {
    type: "arc",
    to,
    r: chord / (2 * Math.sin(theta / 2)),
    largeArc: Math.abs(bulge) > 1,
    ccw: bulge > 0,
  };
}

function pathFromVertices(
  layer: string,
  verts: { p: Vec; bulge: number }[],
  closed: boolean,
): PathShape | null {
  if (verts.length < 2) return null;
  const segments: PathSegment[] = [];
  for (let i = 1; i < verts.length; i++) {
    segments.push(bulgeSegment(verts[i - 1].p, verts[i].p, verts[i - 1].bulge));
  }
  if (closed) {
    const last = verts[verts.length - 1];
    const first = verts[0];
    if (last.p.x !== first.p.x || last.p.y !== first.p.y || last.bulge !== 0) {
      segments.push(bulgeSegment(last.p, first.p, last.bulge));
    }
  }
  return { kind: "path", layer, start: verts[0].p, segments, closed };
}

function arcShape(
  layer: string,
  c: Vec,
  r: number,
  startDeg: number,
  endDeg: number,
): CadShape {
  let sweep = (((endDeg - startDeg) % 360) + 360) % 360;
  if (sweep === 0) sweep = 360;
  if (sweep === 360) return { kind: "circle", layer, center: c, r };
  const a1 = (startDeg * Math.PI) / 180;
  const a2 = (endDeg * Math.PI) / 180;
  return {
    kind: "path",
    layer,
    start: { x: c.x + r * Math.cos(a1), y: c.y + r * Math.sin(a1) },
    segments: [
      {
        type: "arc",
        to: { x: c.x + r * Math.cos(a2), y: c.y + r * Math.sin(a2) },
        r,
        largeArc: sweep > 180,
        ccw: true,
      },
    ],
    closed: false,
  };
}

/** Evaluates a B-spline with de Boor's algorithm. */
function splinePoints(
  degree: number,
  knots: number[],
  ctrl: Vec[],
  samplesPerSpan = 8,
): Vec[] {
  const n = ctrl.length;
  const p = degree;
  if (knots.length !== n + p + 1) return ctrl;
  const lo = knots[p];
  const hi = knots[n];
  if (!(hi > lo)) return ctrl;
  const count = Math.max(2, (n - p) * samplesPerSpan);
  const out: Vec[] = [];
  for (let s = 0; s <= count; s++) {
    const t = Math.min(lo + ((hi - lo) * s) / count, hi);
    let k = p;
    while (k < n - 1 && t >= knots[k + 1]) k++;
    const d = ctrl.slice(k - p, k + 1).map((v) => ({ ...v }));
    for (let r = 1; r <= p; r++) {
      for (let j = p; j >= r; j--) {
        const den = knots[j + 1 + k - r] - knots[j + k - p];
        const a = den === 0 ? 0 : (t - knots[j + k - p]) / den;
        d[j] = {
          x: (1 - a) * d[j - 1].x + a * d[j].x,
          y: (1 - a) * d[j - 1].y + a * d[j].y,
        };
      }
    }
    out.push(d[p]);
  }
  return out;
}

function points(e: Entity, xCode: number, yCode: number): Vec[] {
  const out: Vec[] = [];
  let x: number | null = null;
  for (const g of e.groups) {
    if (g.code === xCode) x = parseFloat(g.value);
    else if (g.code === yCode && x !== null) {
      out.push({ x, y: parseFloat(g.value) });
      x = null;
    }
  }
  return out.filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y));
}

/** Strips MTEXT formatting codes and splits it into lines. */
export function mtextLines(raw: string): string[] {
  const text = raw
    .replace(/\\P/gi, "\n")
    .replace(/\\~/g, " ")
    .replace(/\\[ACcFfHhQqTtWw][^;]*;/g, "")
    .replace(/\\[LlOoKk]/g, "")
    .replace(/\\S([^;^/#]*)[/^#]([^;]*);/g, "$1/$2")
    .replace(/%%[dD]/g, "°")
    .replace(/%%[pP]/g, "±")
    .replace(/%%[cC]/g, "⌀")
    .replace(/\\\\/g, "\\")
    .replace(/[{}]/g, "");
  return text.split("\n");
}

const H_ALIGN: Record<number, TextShape["hAlign"]> = {
  0: "start",
  1: "middle",
  2: "end",
};

function textShape(e: Entity, layer: string): TextShape | null {
  const raw = str(e, 1);
  if (raw === null || raw.trim() === "") return null;
  const text =
    e.type === "MTEXT"
      ? mtextLines(extra(e) + raw)
      : [raw.replace(/%%[dD]/g, "°")];
  let at: Vec = { x: num(e, 10), y: num(e, 20) };
  let hAlign: TextShape["hAlign"] = "start";
  let vAlign: TextShape["vAlign"] = "baseline";
  let rotation = num(e, 50);
  if (e.type === "MTEXT") {
    const attach = num(e, 71, 1);
    hAlign = (["start", "middle", "end"] as const)[(attach - 1) % 3];
    vAlign = (["top", "middle", "bottom"] as const)[
      Math.floor((attach - 1) / 3)
    ];
    if (
      e.groups.some((g) => g.code === 11) &&
      !e.groups.some((g) => g.code === 50)
    ) {
      rotation = (Math.atan2(num(e, 21), num(e, 11)) * 180) / Math.PI;
    }
  } else {
    const h = num(e, 72);
    const v = num(e, 73);
    hAlign = H_ALIGN[h] ?? "start";
    vAlign =
      (["baseline", "bottom", "middle", "top"] as const)[v] ?? "baseline";
    if (
      (h !== 0 || v !== 0) &&
      h !== 3 &&
      h !== 5 &&
      e.groups.some((g) => g.code === 11)
    ) {
      at = { x: num(e, 11), y: num(e, 21) };
    }
  }
  return {
    kind: "text",
    layer,
    at,
    height: num(e, 40, 1) || 1,
    rotation,
    lines: text,
    hAlign,
    vAlign,
  };
}

/** MTEXT longer than 250 characters is split into group 3 chunks before group 1. */
function extra(e: Entity): string {
  return e.groups
    .filter((g) => g.code === 3)
    .map((g) => g.value)
    .join("");
}

/** Reads the entities of one section/block into shapes and INSERTs. */
interface ReadResult {
  shapes: CadShape[];
  inserts: Insert[];
  /** Number of entities seen, drawn or not. */
  count: number;
}

export interface Insert {
  name: string;
  at: Vec;
  sx: number;
  sy: number;
  rotation: number;
  layer: string;
}

function readEntities(
  entities: Entity[],
  warn: (key: string, v?: Record<string, string | number>) => void,
): ReadResult {
  const shapes: CadShape[] = [];
  const inserts: Insert[] = [];
  let count = 0;
  for (let i = 0; i < entities.length; i++) {
    const e = entities[i];
    const layer = layerOf(e);
    count++;
    switch (e.type) {
      case "LINE":
        shapes.push({
          kind: "path",
          layer,
          start: { x: num(e, 10), y: num(e, 20) },
          segments: [{ type: "line", to: { x: num(e, 11), y: num(e, 21) } }],
          closed: false,
        });
        break;
      case "LWPOLYLINE": {
        const verts: { p: Vec; bulge: number }[] = [];
        let cur: { p: Vec; bulge: number } | null = null;
        let x: number | null = null;
        for (const g of e.groups) {
          if (g.code === 10) x = parseFloat(g.value);
          else if (g.code === 20 && x !== null) {
            cur = { p: { x, y: parseFloat(g.value) }, bulge: 0 };
            verts.push(cur);
            x = null;
          } else if (g.code === 42 && cur) cur.bulge = parseFloat(g.value) || 0;
        }
        const s = pathFromVertices(layer, verts, (num(e, 70) & 1) === 1);
        if (s) shapes.push(s);
        break;
      }
      case "POLYLINE": {
        const flags = num(e, 70);
        const verts: { p: Vec; bulge: number }[] = [];
        while (i + 1 < entities.length && entities[i + 1].type === "VERTEX") {
          i++;
          const v = entities[i];
          // Skip spline-frame control vertices (16) and mesh faces (128).
          if ((num(v, 70) & 16) === 0 && (num(v, 70) & 128) === 0) {
            verts.push({
              p: { x: num(v, 10), y: num(v, 20) },
              bulge: num(v, 42),
            });
          }
        }
        if (i + 1 < entities.length && entities[i + 1].type === "SEQEND") i++;
        if (flags & (16 | 64)) {
          warn("meshSkipped");
          break;
        }
        const s = pathFromVertices(layer, verts, (flags & 1) === 1);
        if (s) shapes.push(s);
        break;
      }
      case "ARC":
        shapes.push(
          arcShape(
            layer,
            { x: num(e, 10), y: num(e, 20) },
            num(e, 40),
            num(e, 50),
            num(e, 51),
          ),
        );
        break;
      case "CIRCLE":
        shapes.push({
          kind: "circle",
          layer,
          center: { x: num(e, 10), y: num(e, 20) },
          r: num(e, 40),
        });
        break;
      case "ELLIPSE": {
        const c = { x: num(e, 10), y: num(e, 20) };
        const major = { x: num(e, 11), y: num(e, 21) };
        const ratio = num(e, 40, 1);
        const a0 = num(e, 41, 0);
        let a1 = num(e, 42, Math.PI * 2);
        if (a1 <= a0) a1 += Math.PI * 2;
        const pts: Vec[] = [];
        const steps = 72;
        for (let s = 0; s <= steps; s++) {
          const t = a0 + ((a1 - a0) * s) / steps;
          const u = Math.cos(t);
          const v = Math.sin(t) * ratio;
          pts.push({
            x: c.x + major.x * u - major.y * v,
            y: c.y + major.y * u + major.x * v,
          });
        }
        const path = pathFromVertices(
          layer,
          pts.map((p) => ({ p, bulge: 0 })),
          false,
        );
        if (path) shapes.push(path);
        break;
      }
      case "SPLINE": {
        const degree = num(e, 71, 3);
        const knots = e.groups
          .filter((g) => g.code === 40)
          .map((g) => parseFloat(g.value));
        const fit = points(e, 11, 21);
        const ctrl = points(e, 10, 20);
        let pts = fit.length >= 2 ? fit : splinePoints(degree, knots, ctrl);
        if (pts.length < 2) pts = ctrl;
        if ((num(e, 70) & 1) === 1 && pts.length > 2) pts = [...pts, pts[0]];
        const path = pathFromVertices(
          layer,
          pts.map((p) => ({ p, bulge: 0 })),
          false,
        );
        if (path) shapes.push(path);
        warn("splineApproximated");
        break;
      }
      case "POINT":
        shapes.push({
          kind: "point",
          layer,
          at: { x: num(e, 10), y: num(e, 20) },
        });
        break;
      case "TEXT":
      case "MTEXT": {
        const t = textShape(e, layer);
        if (t) shapes.push(t);
        break;
      }
      case "INSERT":
        inserts.push({
          name: (str(e, 2) ?? "").trim(),
          at: { x: num(e, 10), y: num(e, 20) },
          sx: num(e, 41, 1),
          sy: num(e, 42, 1),
          rotation: num(e, 50),
          layer,
        });
        break;
      case "VERTEX":
      case "SEQEND":
      case "ATTRIB":
      case "ATTDEF":
        count--;
        break;
      default:
        warn("entitySkipped", { type: e.type });
    }
  }
  return { shapes, inserts, count };
}

/** A BLOCK as read from the file; shapes are in block coordinates. */
export interface DxfBlock {
  name: string;
  base: Vec;
  shapes: CadShape[];
  inserts: Insert[];
}

function readBlocks(entities: Entity[], warn: WarnFn): DxfBlock[] {
  const blocks: DxfBlock[] = [];
  let i = 0;
  while (i < entities.length) {
    if (entities[i].type !== "BLOCK") {
      i++;
      continue;
    }
    const head = entities[i];
    let j = i + 1;
    while (j < entities.length && entities[j].type !== "ENDBLK") j++;
    const read = readEntities(entities.slice(i + 1, j), warn);
    blocks.push({
      name: (str(head, 2) ?? "").trim(),
      base: { x: num(head, 10), y: num(head, 20) },
      shapes: read.shapes,
      inserts: read.inserts,
    });
    i = j + 1;
  }
  return blocks;
}

type WarnFn = (key: string, v?: Record<string, string | number>) => void;

/** Everything read from a DXF before units are applied. */
export interface DxfDocument extends CadParseResult {
  blocks: DxfBlock[];
  /** Inserts at the top level of the ENTITIES section. */
  inserts: Insert[];
  /** Per piece (same order as `pieces`): the block it came from. */
  pieceBlocks: string[];
}

function layerTable(entities: Entity[]): string[] {
  const hidden: string[] = [];
  for (const e of entities) {
    if (e.type !== "LAYER") continue;
    const name = (str(e, 2) ?? "").trim();
    // Group 70 bit 1: frozen. Group 62 negative: layer off.
    if ((num(e, 70) & 1) === 1 || num(e, 62) < 0) hidden.push(name);
  }
  return hidden;
}

export function parseDxf(text: string): DxfDocument {
  const warnings: CadWarning[] = [];
  const warned = new Set<string>();
  const warn: WarnFn = (key, values) => {
    const id = key + JSON.stringify(values ?? {});
    if (warned.has(id)) return;
    warned.add(id);
    warnings.push({ key, values });
  };

  const sections = readSections(tokenize(text));
  const header = readHeader(sections.get("HEADER") ?? []);
  const blocks = readBlocks(sections.get("BLOCKS") ?? [], warn);
  const top = readEntities(sections.get("ENTITIES") ?? [], warn);
  const hiddenLayers = layerTable(sections.get("TABLES") ?? []);

  // AAMA annotations: "Piece Name: FRONT" text in a piece block or the file.
  const annotations: Record<string, string> = {};
  const pieces: DxfDocument["pieces"] = [];
  const pieceBlocks: string[] = [];
  for (const b of blocks) {
    if (b.name.startsWith("*")) continue; // *Model_Space, *Paper_Space, anonymous
    const notes: Record<string, string> = {};
    for (const s of b.shapes) {
      if (s.kind !== "text") continue;
      for (const line of s.lines) {
        const a = parseAnnotation(line);
        if (a) notes[a.key] = a.value;
      }
    }
    const hasCut = b.shapes.some(
      (s) => s.kind === "path" && aamaCategory(s.layer) === "cut",
    );
    if (!hasCut && Object.keys(notes).length === 0) continue;
    const piece: DxfDocument["pieces"][number] = {
      name: b.name,
      size: null,
      quantity: null,
      category: null,
      material: null,
      annotations: notes,
      blockName: b.name,
    };
    for (const [key, value] of Object.entries(notes)) {
      switch (pieceField(key)) {
        case "name":
          if (value) piece.name = value;
          break;
        case "size":
          piece.size = value || null;
          break;
        case "quantity": {
          const q = parseInt(value, 10);
          piece.quantity = Number.isFinite(q) ? q : null;
          break;
        }
        case "category":
          piece.category = value || null;
          break;
        case "material":
          piece.material = value || null;
          break;
      }
    }
    pieces.push(piece);
    pieceBlocks.push(b.name);
  }
  for (const s of top.shapes) {
    if (s.kind !== "text") continue;
    for (const line of s.lines) {
      const a = parseAnnotation(line);
      if (a) annotations[a.key] = a.value;
    }
  }

  const insunits = header.get("$INSUNITS");
  let units: CadUnits | null = null;
  if (insunits !== undefined && INSUNITS_MM[insunits]) {
    units = { mmPerUnit: INSUNITS_MM[insunits], source: "insunits" };
  } else {
    const key = Object.keys(annotations).find(
      (k) => k.toLowerCase() === "units",
    );
    const mm = key ? aamaUnitsMm(annotations[key]) : null;
    if (mm !== null) units = { mmPerUnit: mm, source: "aama" };
  }
  const measurement = header.get("$MEASUREMENT");
  const suggestedMmPerUnit =
    units !== null
      ? null
      : measurement === 0
        ? 25.4
        : measurement === 1
          ? 1
          : null;

  const isAama =
    pieces.length > 0 ||
    [...blocks.flatMap((b) => b.shapes), ...top.shapes].some(
      (s) => /^\d+$/.test(s.layer) && aamaCategory(s.layer) !== "other",
    );

  return {
    format: isAama ? "aama" : "dxf",
    shapes: top.shapes,
    pieces,
    units,
    suggestedMmPerUnit,
    annotations,
    hiddenLayers,
    warnings,
    blocks,
    inserts: top.inserts,
    pieceBlocks,
  };
}
