import { readFileSync } from "fs";
import { join } from "path";
import {
  buildCadDrawing,
  CadCategory,
  isCadFileName,
  parseCad,
  parseDxf,
  parseHpgl,
  renderCad,
  userUnits,
  aamaCategory,
} from "./index";
import { mtextLines } from "./dxf";

const fixture = (name: string) =>
  readFileSync(join(__dirname, "__fixtures__", name), "utf8");

describe("aama layers", () => {
  it("maps layer numbers to categories", () => {
    expect(aamaCategory("1")).toBe(CadCategory.Cut);
    expect(aamaCategory("14")).toBe(CadCategory.Sew);
    expect(aamaCategory("7")).toBe(CadCategory.Grainline);
    expect(aamaCategory("4")).toBe(CadCategory.Notch);
    expect(aamaCategory("13")).toBe(CadCategory.DrillHole);
    expect(aamaCategory("labels")).toBe(CadCategory.Other);
  });
});

describe("parseDxf (AAMA)", () => {
  const doc = parseDxf(fixture("aama-mm.dxf"));

  it("detects AAMA and reads units from $INSUNITS", () => {
    expect(doc.format).toBe("aama");
    expect(doc.units).toEqual({ mmPerUnit: 1, source: "insunits" });
  });

  it("reads piece annotations", () => {
    expect(doc.pieces.map((p) => p.name)).toEqual(["FRONT", "SLEEVE"]);
    expect(doc.pieces[0]).toMatchObject({
      size: "M",
      quantity: 2,
      category: "SELF",
      blockName: "FRONT",
    });
    expect(doc.annotations["Style Name"]).toBe("TEST TEE");
  });

  it("reports frozen layers as hidden", () => {
    expect(doc.hiddenLayers).toEqual(["11"]);
  });

  it("flags splines as approximated", () => {
    expect(doc.warnings.map((w) => w.key)).toContain("splineApproximated");
  });
});

describe("buildCadDrawing", () => {
  const doc = parseDxf(fixture("aama-mm.dxf"));
  const drawing = buildCadDrawing(doc, doc.units!);

  it("produces ParsedPiece[] with geometry in mm", () => {
    const front = drawing.pieces[0];
    expect(front.bounds!.width).toBeCloseTo(100);
    expect(front.bounds!.height).toBeCloseTo(200);
    expect(front.notches).toHaveLength(1);
    expect(front.drillHoles).toHaveLength(2);
    expect(front.grainline).not.toBeNull();
    const [a, b] = front.grainline!;
    expect(Math.hypot(b.x - a.x, b.y - a.y)).toBeCloseTo(120);
  });

  it("draws at true size with named layers", () => {
    expect(drawing.svg).toMatch(/viewBox="0 0 [\d.]+ [\d.]+"/);
    const w = Number(drawing.svg.match(/ width="([\d.]+)mm"/)![1]);
    expect(w).toBeCloseTo(drawing.widthMm, 2);
    // FRONT at x=50 (100 wide), SLEEVE at x=250 (80 wide) + margins and text.
    expect(drawing.widthMm).toBeGreaterThan(330);
    expect(drawing.widthMm).toBeLessThan(345);
    for (const label of [
      "Cut line",
      "Sew line",
      "Grainline",
      "Notches",
      "Drill holes",
      "Text",
    ]) {
      expect(drawing.svg).toContain(`inkscape:label="${label}"`);
    }
    expect(drawing.svg).toContain('inkscape:groupmode="layer"');
    // hidden layer 11 not drawn
    expect(drawing.svg).not.toContain('inkscape:label="Internal"');
  });

  it("scales by units", () => {
    const inches = buildCadDrawing(doc, userUnits(25.4));
    expect(inches.pieces[0].bounds!.width).toBeCloseTo(100 * 25.4);
  });

  it("draws the notch as a tick into the piece", () => {
    const notchGroup = drawing.svg.match(
      /id="layer-notches"[^>]*>(.*?)<\/g>/s,
    )![1];
    // Notch on the left edge of FRONT, pointing right (into the piece), 5 mm long.
    const x = drawing.pieces[0].bounds!.x;
    expect(notchGroup).toContain(`M${x} `);
    expect(notchGroup).toContain(`L${x + 5} `);
  });
});

describe("DXF units", () => {
  it("is null when the file doesn't state units, with a $MEASUREMENT suggestion", () => {
    const doc = parseDxf(fixture("aama-nounits.dxf"));
    expect(doc.units).toBeNull();
    expect(doc.suggestedMmPerUnit).toBe(1);
    expect(renderCad(doc, null)).toBeNull();
    expect(renderCad(doc, userUnits(10))).not.toBeNull();
  });

  it("reads an AAMA Units annotation", () => {
    const doc = parseDxf(fixture("aama-units-annotation.dxf"));
    expect(doc.units).toEqual({ mmPerUnit: 1, source: "aama" });
  });

  it("converts inches", () => {
    const doc = parseDxf(fixture("plain-inch.dxf"));
    expect(doc.format).toBe("dxf");
    expect(doc.units!.mmPerUnit).toBe(25.4);
    const d = buildCadDrawing(doc, doc.units!);
    // Line 0..2 in plus margins.
    expect(d.widthMm).toBeGreaterThan(50.8);
    expect(d.svg).toContain("Layer 0");
    expect(d.svg).toContain("Hello");
  });
});

describe("mtextLines", () => {
  it("strips formatting and splits lines", () => {
    expect(mtextLines("{\\fArial|b1;Hi}\\PThere")).toEqual(["Hi", "There"]);
  });
});

describe("parseHpgl", () => {
  const result = parseHpgl(fixture("square.plt"));

  it("defaults to 40 units per mm", () => {
    expect(result.units).toEqual({ mmPerUnit: 1 / 40, source: "hpgl-default" });
  });

  it("builds a path per pen-down stroke, by pen", () => {
    expect(result.shapes).toHaveLength(2);
    expect(result.shapes[0]).toMatchObject({ layer: "Pen 1" });
    expect(result.shapes[1]).toMatchObject({ layer: "Pen 2" });
  });

  it("handles relative moves", () => {
    const p = result.shapes[1];
    if (p.kind !== "path") throw new Error("path");
    expect(p.start).toEqual({ x: 200, y: 200 });
    expect(p.segments.map((s) => s.to)).toEqual([
      { x: 240, y: 200 },
      { x: 240, y: 240 },
      { x: 200, y: 240 },
    ]);
  });

  it("renders at true size: 400 units = 10 mm", () => {
    const d = buildCadDrawing(result, result.units!);
    expect(d.widthMm).toBeCloseTo(10 + 4);
    expect(d.svg).toContain('inkscape:label="Pen 1"');
  });

  it("honours a units-per-mm override", () => {
    const r = parseHpgl(fixture("square.plt"), { unitsPerMm: 100 });
    expect(r.units).toEqual({ mmPerUnit: 0.01, source: "hpgl-user" });
  });
});

describe("parseCad", () => {
  it("picks the parser by content or extension", () => {
    expect(parseCad("a.dxf", fixture("plain-inch.dxf")).format).toBe("dxf");
    expect(parseCad("a.plt", fixture("square.plt")).format).toBe("hpgl");
    expect(parseCad("noext", fixture("aama-mm.dxf")).format).toBe("aama");
  });

  it("recognises file names", () => {
    for (const n of ["A.DXF", "b.plt", "c.hpgl", "d.hpg"]) {
      expect(isCadFileName(n)).toBe(true);
    }
    expect(isCadFileName("a.svg")).toBe(false);
  });
});
