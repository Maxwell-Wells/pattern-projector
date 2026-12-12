import { describe, expect, it } from "@jest/globals";
import {
  buildExportModel,
  mmToPt,
  ptToMm,
  wrapText,
  creditLines,
  latin1,
  readMarkings,
} from "./scene";
import { buildSvg } from "./svg";
import { buildDxf, parseDxfPairs } from "./dxf";
import {
  planTiles,
  rowLabel,
  tileCount,
  registrationPoints,
  tilesWithContent,
} from "./tiling";
import { findCopyright } from "./copyright";
import { sampleRasterPiece, sampleShapePiece } from "./fixtures";

const opts = {
  patternScale: 1,
  sourceName: "my & pattern.pdf",
  testSquares: true,
};

describe("scene", () => {
  it("places pieces at true size in pt", () => {
    const m = buildExportModel([sampleShapePiece()], opts);
    const p = m.pieces[0];
    expect(p.bounds.width).toBeCloseTo(200, 3);
    expect(p.bounds.height).toBeCloseTo(100, 3);
    expect(p.quantity).toBe(3);
    expect(m.testSquares[0].size).toBeCloseTo(mmToPt(100), 6);
    expect(m.testSquares[1].size).toBe(288);
  });
  it("scales raster pieces with the pattern scale and says so", () => {
    const m = buildExportModel([sampleRasterPiece()], {
      ...opts,
      patternScale: 1.1,
    });
    expect(m.pieces[0].bounds.width).toBeCloseTo(220, 3);
    expect(m.credits.join(" ")).toContain("110.0%");
  });
  it("always credits the source and keeps the copyright", () => {
    const l = creditLines({
      sourceName: "a.pdf",
      copyright: ["(c) 2020 Designer"],
      patternScale: 1,
    });
    expect(l[0]).toContain("a.pdf");
    expect(l.join(" ")).toContain("(c) 2020 Designer");
  });
  it("wraps and sanitises text", () => {
    expect(wrapText("aaa bbb ccc", 7)).toEqual(["aaa bbb", "ccc"]);
    expect(latin1("é€")).toBe("é?");
    expect(ptToMm(72)).toBeCloseTo(25.4);
  });
  it("reads optional markings", () => {
    const p = {
      ...sampleShapePiece(),
      markings: [{ kind: "notch", point: { x: 1, y: 2 } }, 5],
    };
    const m = readMarkings(p as never, [1, 0, 0, 1, 10, 0]);
    expect(m).toEqual([
      { kind: "notch", points: [{ x: 11, y: 2 }], text: undefined },
    ]);
  });
  it("detects copyright lines", () => {
    expect(
      findCopyright([
        "Hello",
        "Copyright 2021 Jane Doe. All rights reserved.",
        "(c) 2020 X",
      ]),
    ).toEqual(["Copyright 2021 Jane Doe. All rights reserved.", "(c) 2020 X"]);
    expect(findCopyright(["nothing"])).toEqual([]);
  });
});

describe("tiling", () => {
  it("labels rows", () => {
    expect(rowLabel(0)).toBe("A");
    expect(rowLabel(25)).toBe("Z");
    expect(rowLabel(26)).toBe("AA");
  });
  it("counts tiles with overlap", () => {
    expect(tileCount(500, 500, 20)).toBe(1);
    expect(tileCount(501, 500, 20)).toBe(2);
    expect(tileCount(980, 500, 20)).toBe(2);
    expect(tileCount(981, 500, 20)).toBe(3);
  });
  it("plans a letter grid and picks the better orientation", () => {
    const o = {
      paper: "letter" as const,
      orientation: "auto" as const,
      marginMm: 10,
      overlapMm: 10,
    };
    const plan = planTiles(1400, 300, o);
    expect(plan.pageWidth).toBe(792); // landscape wins
    expect(plan.rows).toBe(1);
    expect(plan.tiles[0].label).toBe("A1");
    expect(plan.tiles[1].x).toBeCloseTo(plan.printableW - plan.overlap);
    expect(() => planTiles(100, 100, { ...o, marginMm: 200 })).toThrow();
  });
  it("finds registration crosses shared by neighbours", () => {
    const plan = planTiles(1000, 300, {
      paper: "a4",
      orientation: "portrait",
      marginMm: 10,
      overlapMm: 10,
    });
    const a = registrationPoints(plan, plan.tiles[0]).map(
      (p) => `${p.x.toFixed(2)},${p.y.toFixed(2)}`,
    );
    const b = registrationPoints(plan, plan.tiles[1]).map(
      (p) => `${p.x.toFixed(2)},${p.y.toFixed(2)}`,
    );
    const shared = a.filter((k) => b.includes(k));
    expect(shared.length).toBeGreaterThanOrEqual(2);
  });
  it("skips blank tiles", () => {
    const plan = planTiles(2000, 300, {
      paper: "a4",
      orientation: "portrait",
      marginMm: 10,
      overlapMm: 0,
    });
    const t = tilesWithContent(plan, [{ x: 0, y: 0, width: 10, height: 10 }]);
    expect(t).toHaveLength(1);
  });
});

describe("svg", () => {
  const model = buildExportModel(
    [sampleShapePiece(), sampleRasterPiece()],
    opts,
  );
  const svg = buildSvg(model);
  it("is in mm with the page size", () => {
    expect(svg).toContain(
      `width="${Math.round(ptToMm(model.width) * 1000) / 1000}mm"`,
    );
  });
  it("is well formed with layers and piece groups", () => {
    const doc = new DOMParser().parseFromString(svg, "image/svg+xml");
    expect(doc.getElementsByTagName("parsererror")).toHaveLength(0);
    const layers = Array.from(doc.querySelectorAll("g[id^=layer-]")).map(
      (g) => g.id,
    );
    expect(layers).toEqual([
      "layer-outline",
      "layer-grainline",
      "layer-labels",
      "layer-markings",
      "layer-credits",
    ]);
    expect(doc.querySelectorAll("#layer-outline > g")).toHaveLength(2);
    expect(svg).toContain("Pocket &lt;A&gt; &amp; co");
    expect(svg).toContain("my &amp; pattern.pdf");
  });
});

describe("dxf", () => {
  const model = buildExportModel(
    [sampleShapePiece(), sampleRasterPiece()],
    opts,
  );
  const pairs = parseDxfPairs(buildDxf(model));
  it("has AAMA layers, blocks and inserts", () => {
    const layers = pairs
      .filter((p, i) => p[0] === 2 && pairs[i - 1]?.[1] === "LAYER")
      .map((p) => p[1]);
    expect(layers).toEqual(expect.arrayContaining(["1", "7"]));
    expect(pairs.filter((p) => p[0] === 0 && p[1] === "BLOCK")).toHaveLength(2);
    expect(pairs.filter((p) => p[0] === 0 && p[1] === "INSERT")).toHaveLength(
      2,
    );
    expect(pairs[pairs.length - 1]).toEqual([0, "EOF"]);
  });
  it("writes piece name, size and quantity text and grainlines on layer 7", () => {
    const texts = pairs.filter((p) => p[0] === 1).map((p) => p[1]);
    expect(texts).toEqual(
      expect.arrayContaining([
        "Piece Name: Pocket <A> & co",
        "Size: M",
        "Quantity: 3",
      ]),
    );
    const lines = pairs.flatMap((p, i) =>
      p[1] === "LINE" && pairs[i + 1][1] === "7" ? [1] : [],
    );
    expect(lines).toHaveLength(2);
  });
  it("is in mm (outline width of 200 pt = 70.5556 mm)", () => {
    expect(buildDxf(model)).toContain("70.5556");
  });
});
