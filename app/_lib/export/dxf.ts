/**
 * DXF writer (AFT-05), AAMA-style layers, R12 ASCII (widest CAD support).
 * Layer 1 outlines (and "Piece Name / Size / Quantity" annotation text),
 * 4 notches, 6 mirror (fold) line, 7 grainline, 8 internal lines, 13 drill
 * points. Each piece is a BLOCK inserted at its position. Units mm, y up.
 */
import { Pt } from "../pieces";
import { ExportModel, ExportPiece, MM_PER_PT } from "./scene";

export const DXF_LAYERS: [string, string][] = [
  ["1", "Piece boundary"],
  ["4", "Notches"],
  ["6", "Mirror line"],
  ["7", "Grainline"],
  ["8", "Internal lines"],
  ["13", "Drill holes"],
];

class Writer {
  out: string[] = [];
  g(code: number, value: string | number) {
    this.out.push(String(code), typeof value === "number" ? fmt(value) : value);
  }
}

export function fmt(v: number): string {
  const r = Math.round(v * 10000) / 10000;
  return String(Object.is(r, -0) ? 0 : r);
}

/** Block names: letters, digits, _ and - only, unique. */
export function blockName(p: ExportPiece, used: Set<string>): string {
  let base =
    (p.name || "Piece")
      .replace(/[^A-Za-z0-9_-]+/g, "_")
      .replace(/^_+|_+$/g, "") || "Piece";
  base = `${p.index}_${base}`.slice(0, 31);
  let name = base;
  let i = 2;
  while (used.has(name.toUpperCase())) name = `${base.slice(0, 28)}_${i++}`;
  used.add(name.toUpperCase());
  return name;
}

/** DXF text can't hold line breaks. */
function clean(s: string): string {
  return s.replace(/[\r\n]+/g, " ").trim();
}

export function buildDxf(model: ExportModel): string {
  const w = new Writer();
  // Origin per piece: top-left of its bounds; block coords are relative.
  const X = (v: number) => v * MM_PER_PT;
  const Y = (v: number) => -v * MM_PER_PT;

  w.g(0, "SECTION");
  w.g(2, "HEADER");
  w.g(9, "$ACADVER");
  w.g(1, "AC1009");
  w.g(9, "$INSUNITS");
  w.g(70, 4);
  w.g(9, "$MEASUREMENT");
  w.g(70, 1);
  w.g(0, "ENDSEC");

  w.g(0, "SECTION");
  w.g(2, "TABLES");
  w.g(0, "TABLE");
  w.g(2, "LTYPE");
  w.g(70, 1);
  w.g(0, "LTYPE");
  w.g(2, "CONTINUOUS");
  w.g(70, 0);
  w.g(3, "Solid line");
  w.g(72, 65);
  w.g(73, 0);
  w.g(40, 0);
  w.g(0, "ENDTAB");
  w.g(0, "TABLE");
  w.g(2, "LAYER");
  w.g(70, DXF_LAYERS.length);
  for (const [name] of DXF_LAYERS) {
    w.g(0, "LAYER");
    w.g(2, name);
    w.g(70, 0);
    w.g(62, 7);
    w.g(6, "CONTINUOUS");
  }
  w.g(0, "ENDTAB");
  w.g(0, "ENDSEC");

  const used = new Set<string>();
  const names = new Map<string, string>();
  const origin = new Map<string, Pt>();

  const poly = (layer: string, pts: Pt[], o: Pt, closed: boolean) => {
    w.g(0, "POLYLINE");
    w.g(8, layer);
    w.g(66, 1);
    w.g(70, closed ? 1 : 0);
    for (const p of pts) {
      w.g(0, "VERTEX");
      w.g(8, layer);
      w.g(10, X(p.x - o.x));
      w.g(20, Y(p.y - o.y));
    }
    w.g(0, "SEQEND");
    w.g(8, layer);
  };
  const line = (layer: string, a: Pt, b: Pt, o: Pt) => {
    w.g(0, "LINE");
    w.g(8, layer);
    w.g(10, X(a.x - o.x));
    w.g(20, Y(a.y - o.y));
    w.g(11, X(b.x - o.x));
    w.g(21, Y(b.y - o.y));
  };
  const text = (layer: string, at: Pt, h: number, s: string, o: Pt) => {
    w.g(0, "TEXT");
    w.g(8, layer);
    w.g(10, X(at.x - o.x));
    w.g(20, Y(at.y - o.y));
    w.g(40, h);
    w.g(1, clean(s));
  };

  w.g(0, "SECTION");
  w.g(2, "BLOCKS");
  for (const p of model.pieces) {
    const name = blockName(p, used);
    names.set(p.id, name);
    const o = { x: p.bounds.x, y: p.bounds.y };
    origin.set(p.id, o);
    w.g(0, "BLOCK");
    w.g(8, "1");
    w.g(2, name);
    w.g(70, 0);
    w.g(10, 0);
    w.g(20, 0);
    w.g(3, name);
    poly("1", p.outline, o, true);
    for (const h of p.holes) poly("1", h, o, true);
    // AAMA annotation text
    const th = 5;
    const base = { x: p.labelPoint.x, y: p.labelPoint.y };
    const notes = [
      `Piece Name: ${p.name || "Piece"}`,
      `Size: ${p.size}`,
      `Quantity: ${p.quantity}`,
      ...p.cuts.map(
        (c) =>
          `Material: ${c.material} x${c.quantity}${c.pair ? " (pair)" : ""}`,
      ),
    ];
    if (p.number) notes.splice(1, 0, `Piece Number: ${p.number}`);
    if (p.onFold) notes.push("Cut on fold");
    if (p.notes) notes.push(`Annotation: ${p.notes}`);
    notes.forEach((s, i) =>
      text(
        "1",
        { x: base.x, y: base.y + (i * th * 1.4) / MM_PER_PT },
        th,
        s,
        o,
      ),
    );
    if (p.grain) line("7", p.grain.line[0], p.grain.line[1], o);
    else if (p.grainline) line("7", p.grainline[0], p.grainline[1], o);
    if (p.foldLine) line("6", p.foldLine[0], p.foldLine[1], o);
    for (const m of p.markings) {
      if (m.kind === "line" && m.points.length > 1)
        poly("8", m.points, o, false);
      else if (m.kind === "notch")
        for (const q of m.points) line("4", q, { x: q.x, y: q.y + 3 }, o);
      else if (m.kind === "text") text("8", m.points[0], 3, m.text ?? "", o);
      else
        for (const q of m.points) {
          w.g(0, "CIRCLE");
          w.g(8, "13");
          w.g(10, X(q.x - o.x));
          w.g(20, Y(q.y - o.y));
          w.g(40, 1.5);
        }
    }
    w.g(0, "ENDBLK");
    w.g(8, "1");
  }
  w.g(0, "ENDSEC");

  w.g(0, "SECTION");
  w.g(2, "ENTITIES");
  for (const p of model.pieces) {
    const o = origin.get(p.id)!;
    w.g(0, "INSERT");
    w.g(8, "1");
    w.g(2, names.get(p.id)!);
    w.g(10, X(o.x));
    w.g(20, Y(o.y));
  }
  w.g(0, "ENDSEC");
  w.g(0, "EOF");
  return w.out.join("\n") + "\n";
}

/** Minimal reader used by tests and to validate output: [code, value] pairs. */
export function parseDxfPairs(src: string): [number, string][] {
  const lines = src.split(/\r?\n/);
  const out: [number, string][] = [];
  for (let i = 0; i + 1 < lines.length; i += 2) {
    out.push([Number(lines[i].trim()), lines[i + 1]]);
  }
  return out;
}
