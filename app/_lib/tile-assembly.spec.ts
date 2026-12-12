/**
 * @jest-environment node
 */
import { PDFDocument, PDFPage, rgb, StandardFonts } from "@cantoo/pdf-lib";
import { LineDirection, StitchSettings } from "./interfaces/stitch-settings";
import {
  applyAffine,
  buildPageRange,
  computeTileLayout,
  pageToDisplayMatrix,
  tileMatrix,
  TileLayout,
} from "./tile-layout";
import {
  alignByRegistration,
  checkSeams,
  detectRegistrationMarks,
  detectTrim,
  loadPageGeometry,
  overlapForTrim,
  PageGeometry,
  RegistrationMark,
  trimConsensus,
} from "./tile-detect";
import {
  guessGrid,
  guessGridFromLabels,
  parseTileLabel,
  TextItemLike,
  transposeGuess,
} from "./tile-grid-guess";
import { getPageNumbers } from "./get-page-numbers";
import { savePDF } from "./pdfstitcher";

// eslint-disable-next-line @typescript-eslint/no-var-requires
const pdfjs = require("pdfjs-dist/legacy/build/pdf.js");

const PAGE_W = 612;
const PAGE_H = 792;
const MARGIN = 36;
const INNER_W = PAGE_W - 2 * MARGIN;
const INNER_H = PAGE_H - 2 * MARGIN;

interface Pt {
  x: number;
  y: number;
}

/** Lines of the whole (untiled) pattern, in pattern coordinates (y down). */
const PATTERN_LINES: [Pt, Pt][] = [
  [
    { x: 30, y: 100 },
    { x: 1050, y: 1300 },
  ],
  [
    { x: 100, y: 1400 },
    { x: 1000, y: 50 },
  ],
  [
    { x: 0, y: 300 },
    { x: 1080, y: 420 },
  ],
  [
    { x: 0, y: 1000 },
    { x: 1080, y: 900 },
  ],
  [
    { x: 300, y: 0 },
    { x: 380, y: 1440 },
  ],
  [
    { x: 800, y: 0 },
    { x: 700, y: 1440 },
  ],
];

/** Registration targets on the seams, in pattern coordinates. */
const PATTERN_MARKS: Pt[] = [
  { x: INNER_W - 15, y: 200 },
  { x: INNER_W - 15, y: 1200 },
  { x: 200, y: INNER_H - 15 },
  { x: 900, y: INNER_H - 15 },
];

type Decoration = "border" | "cropMarks" | "none";

interface TileOptions {
  decoration: Decoration;
  /** Printing error of each page (index = page - 1), in points */
  errors?: Pt[];
  marks?: "circle" | "diamond" | "cross" | "target" | "none";
  labels?: string[];
  mapPage?: boolean;
}

function drawMark(page: PDFPage, at: Pt, kind: string) {
  const y = PAGE_H - at.y;
  const black = rgb(0, 0, 0);
  if (kind === "circle" || kind === "target") {
    page.drawCircle({
      x: at.x,
      y,
      size: 6,
      borderColor: black,
      borderWidth: 0.5,
    });
  }
  if (kind === "cross" || kind === "target") {
    page.drawLine({
      start: { x: at.x - 8, y },
      end: { x: at.x + 8, y },
      thickness: 0.5,
    });
    page.drawLine({
      start: { x: at.x, y: y - 8 },
      end: { x: at.x, y: y + 8 },
      thickness: 0.5,
    });
  }
  if (kind === "diamond") {
    page.drawSvgPath(
      `M ${at.x} ${at.y - 6} L ${at.x + 6} ${at.y} L ${at.x} ${at.y + 6} L ${at.x - 6} ${at.y} Z`,
      {
        x: 0,
        y: PAGE_H,
        borderColor: black,
        borderWidth: 0.5,
      },
    );
  }
}

/** A 2 × 2 tiled pattern: pages 1, 2 on top, 3, 4 below. */
async function makeTiledPdf(options: TileOptions): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  if (options.mapPage) {
    const map = doc.addPage([PAGE_W, PAGE_H]);
    map.drawText("Page layout", { x: 72, y: 700, size: 14, font });
    [
      [2, 3],
      [4, 5],
    ].forEach((row, r) =>
      row.forEach((n, c) =>
        map.drawText(String(n), {
          x: 150 + c * 120,
          y: 500 - r * 120,
          size: 30,
          font,
        }),
      ),
    );
  }
  for (let i = 0; i < 4; i++) {
    const row = Math.floor(i / 2);
    const col = i % 2;
    const e = options.errors?.[i] ?? { x: 0, y: 0 };
    const page = doc.addPage([PAGE_W, PAGE_H]);
    const local = (p: Pt) => ({
      x: MARGIN + p.x - col * INNER_W + e.x,
      y: MARGIN + p.y - row * INNER_H + e.y,
    });
    const toPdf = (p: Pt) => ({ x: p.x, y: PAGE_H - p.y });
    for (const [a, b] of PATTERN_LINES) {
      page.drawLine({
        start: toPdf(local(a)),
        end: toPdf(local(b)),
        thickness: 1,
      });
    }
    const kind = options.marks ?? "none";
    if (kind !== "none") {
      for (const m of PATTERN_MARKS) {
        const p = local(m);
        if (p.x > 0 && p.x < PAGE_W && p.y > 0 && p.y < PAGE_H) {
          drawMark(page, p, kind);
        }
      }
    }
    if (options.decoration === "border") {
      page.drawRectangle({
        x: MARGIN + e.x,
        y: MARGIN - e.y,
        width: INNER_W,
        height: INNER_H,
        borderColor: rgb(0, 0, 0),
        borderWidth: 0.5,
      });
    } else if (options.decoration === "cropMarks") {
      const corners = [
        [MARGIN, MARGIN, -1, -1],
        [PAGE_W - MARGIN, MARGIN, 1, -1],
        [PAGE_W - MARGIN, PAGE_H - MARGIN, 1, 1],
        [MARGIN, PAGE_H - MARGIN, -1, 1],
      ];
      for (const [x, y, dx, dy] of corners) {
        // Marks outside the trim corner with a 6 pt gap, like printers' marks.
        page.drawLine({
          start: { x: x + e.x, y: y - e.y + dy * 6 },
          end: { x: x + e.x, y: y - e.y + dy * 26 },
          thickness: 0.5,
        });
        page.drawLine({
          start: { x: x + e.x + dx * 6, y: y - e.y },
          end: { x: x + e.x + dx * 26, y: y - e.y },
          thickness: 0.5,
        });
      }
    }
    const label = options.labels?.[i];
    if (label) {
      page.drawText(label, { x: 280, y: 380, size: 36, font });
      page.drawText("see " + label, { x: 60, y: 60, size: 8, font });
    }
  }
  return doc.save();
}

async function loadPdf(bytes: Uint8Array) {
  return pdfjs.getDocument({ data: bytes.slice(), verbosity: 0 }).promise;
}

async function geometries(bytes: Uint8Array) {
  const pdf = await loadPdf(bytes);
  const map = new Map<number, PageGeometry>();
  for (let p = 1; p <= pdf.numPages; p++) {
    map.set(p, await loadPageGeometry(await pdf.getPage(p)));
  }
  return map;
}

function settings(extra: Partial<StitchSettings> = {}): StitchSettings {
  return {
    key: "test",
    lineCount: 2,
    lineDirection: LineDirection.Column,
    edgeInsets: { horizontal: 0, vertical: 0 },
    pageRange: "1-4",
    ...extra,
  };
}

function layoutFor(s: StitchSettings, geo: Map<number, PageGeometry>) {
  return computeTileLayout(
    getPageNumbers(s.pageRange, geo.size),
    (p) => geo.get(p),
    s,
  );
}

describe("tile layout", () => {
  test("places tiles like the viewer grid", () => {
    const size = () => ({ width: 100, height: 200 });
    const cols = computeTileLayout([1, 2, 3, 4, 5], size, {
      lineCount: 2,
      lineDirection: LineDirection.Column,
      edgeInsets: { horizontal: 10, vertical: 20 },
    });
    expect(cols.rows).toBe(3);
    expect(cols.cols).toBe(2);
    expect(cols.tiles.map((t) => [t.x, t.y])).toEqual([
      [0, 0],
      [90, 0],
      [0, 180],
      [90, 180],
      [0, 360],
    ]);
    expect(cols.width).toBe(190);
    expect(cols.height).toBe(560);
    const rows = computeTileLayout([1, 2, 3], size, {
      lineCount: 2,
      lineDirection: LineDirection.Row,
      edgeInsets: { horizontal: 0, vertical: 0 },
    });
    expect(rows.tiles.map((t) => [t.row, t.col])).toEqual([
      [0, 0],
      [1, 0],
      [0, 1],
    ]);
  });

  test("old settings without offsets or trim still work", () => {
    const layout = computeTileLayout([1], () => ({ width: 10, height: 20 }), {
      lineCount: 1,
      lineDirection: LineDirection.Column,
      edgeInsets: { horizontal: 0, vertical: 0 },
    });
    expect(layout.tiles[0].offset).toEqual({ x: 0, y: 0, rotation: 0 });
    expect(layout.tiles[0].visible).toEqual({
      x: 0,
      y: 0,
      width: 10,
      height: 20,
    });
  });

  test("tile matrix shifts and rotates about the page centre", () => {
    const tile = {
      x: 100,
      y: 50,
      width: 20,
      height: 10,
      offset: { x: 1, y: 2, rotation: 90 },
    };
    const m = tileMatrix(tile);
    const centre = applyAffine(m, { x: 10, y: 5 });
    expect(centre.x).toBeCloseTo(111);
    expect(centre.y).toBeCloseTo(57);
    // Clockwise on screen: the top-left corner moves to the top-right.
    const corner = applyAffine(m, { x: 0, y: 0 });
    expect(corner.x).toBeCloseTo(116);
    expect(corner.y).toBeCloseTo(47);
  });

  test("page rotation maps PDF space to the displayed page", () => {
    const box: [number, number, number, number] = [0, 0, 100, 200];
    const topLeftOfDisplay = (rotate: number) => {
      // Find the PDF point that lands on the displayed origin.
      const m = pageToDisplayMatrix(box, rotate);
      const corners = [
        { x: 0, y: 0 },
        { x: 100, y: 0 },
        { x: 100, y: 200 },
        { x: 0, y: 200 },
      ];
      return corners.find((c) => {
        const p = applyAffine(m, c);
        return Math.abs(p.x) < 1e-9 && Math.abs(p.y) < 1e-9;
      });
    };
    expect(topLeftOfDisplay(0)).toEqual({ x: 0, y: 200 });
    expect(topLeftOfDisplay(90)).toEqual({ x: 0, y: 0 });
    expect(topLeftOfDisplay(180)).toEqual({ x: 100, y: 0 });
    expect(topLeftOfDisplay(270)).toEqual({ x: 100, y: 200 });
  });

  test("page ranges keep blank tiles", () => {
    expect(buildPageRange([0, 2, 3, 4, 0, 7])).toBe("0,2-4,0,7");
    expect(getPageNumbers(buildPageRange([0, 2, 3, 0]), 4)).toEqual([
      0, 2, 3, 0,
    ]);
  });
});

describe("trim detection", () => {
  test("finds a printed border rectangle", async () => {
    const geo = await geometries(await makeTiledPdf({ decoration: "border" }));
    const d = detectTrim(geo.get(1)!);
    expect(d?.method).toBe("border");
    expect(d!.margins.left).toBeCloseTo(MARGIN, 1);
    expect(d!.margins.right).toBeCloseTo(MARGIN, 1);
    expect(d!.margins.top).toBeCloseTo(MARGIN, 1);
    expect(d!.margins.bottom).toBeCloseTo(MARGIN, 1);
    expect(overlapForTrim(d!.margins).horizontal).toBeCloseTo(72, 1);
  });

  test("finds corner crop marks", async () => {
    const geo = await geometries(
      await makeTiledPdf({ decoration: "cropMarks", marks: "target" }),
    );
    for (const g of geo.values()) {
      const d = detectTrim(g);
      expect(d?.method).toBe("cropMarks");
      expect(d!.margins.left).toBeCloseTo(MARGIN, 1);
      expect(d!.margins.bottom).toBeCloseTo(MARGIN, 1);
    }
  });

  test("finds nothing on undecorated pages", async () => {
    const geo = await geometries(await makeTiledPdf({ decoration: "none" }));
    expect(detectTrim(geo.get(1)!)).toBeNull();
  });

  test("combines pages and reports how far they differ", async () => {
    const geo = await geometries(
      await makeTiledPdf({
        decoration: "border",
        errors: [
          { x: 0, y: 0 },
          { x: 2, y: 0 },
          { x: 0, y: 0 },
          { x: 0, y: 0 },
        ],
      }),
    );
    const c = trimConsensus(
      Array.from(geo.values()).map((g) => ({
        page: g.page,
        detection: detectTrim(g),
      })),
    );
    expect(c?.detectedPages).toEqual([1, 2, 3, 4]);
    expect(c!.margins.left).toBeCloseTo(MARGIN, 1);
    expect(c!.spread).toBeCloseTo(2, 1);
  });
});

describe("registration marks", () => {
  test.each(["circle", "diamond", "cross", "target"] as const)(
    "finds %s marks near the edges",
    async (kind) => {
      const geo = await geometries(
        await makeTiledPdf({ decoration: "border", marks: kind }),
      );
      const marks = detectRegistrationMarks(geo.get(1)!);
      const expected = kind === "target" ? "circle+cross" : kind;
      expect(marks.length).toBeGreaterThanOrEqual(2);
      expect(marks.every((m) => m.kind === expected)).toBe(true);
      // The first mark is 15 pt inside the right border.
      expect(
        marks.some(
          (m) =>
            Math.abs(m.x - (MARGIN + INNER_W - 15)) < 0.1 &&
            Math.abs(m.y - (MARGIN + 200)) < 0.1,
        ),
      ).toBe(true);
    },
  );

  test("aligns misprinted pages and the seam check agrees", async () => {
    const errors = [
      { x: 0, y: 0 },
      { x: 3, y: -2 },
      { x: -1.5, y: 2.5 },
      { x: 1, y: 1 },
    ];
    const geo = await geometries(
      await makeTiledPdf({ decoration: "border", marks: "target", errors }),
    );
    const base = settings({
      edgeInsets: { horizontal: 72, vertical: 72 },
      trim: { top: MARGIN, right: MARGIN, bottom: MARGIN, left: MARGIN },
    });
    const before = checkSeams(layoutFor(base, geo), geo);
    expect(before).toHaveLength(4);
    expect(before.some((s) => s.status === "misaligned")).toBe(true);

    const marks = new Map<number, RegistrationMark[]>();
    for (const g of geo.values()) marks.set(g.page, detectRegistrationMarks(g));
    const result = alignByRegistration(layoutFor(base, geo), marks);
    expect(result.unmatched).toEqual([]);
    for (let p = 1; p <= 4; p++) {
      const o = result.offsets.get(p)!;
      // Page 1 stays put; the others undo their printing error.
      expect(o.x).toBeCloseTo(-errors[p - 1].x, 2);
      expect(o.y).toBeCloseTo(-errors[p - 1].y, 2);
    }
    expect(Math.max(...result.seams.map((s) => s.residual))).toBeLessThan(0.01);

    const aligned = settings({
      ...base,
      pageOffsets: Object.fromEntries(
        Array.from(result.offsets.entries()).map(([p, o]) => [String(p), o]),
      ),
    });
    const after = checkSeams(layoutFor(aligned, geo), geo);
    for (const s of after) {
      expect(s.status).toBe("ok");
      expect(s.matches).toBeGreaterThan(0);
      expect(s.median).toBeLessThan(0.05);
    }
  });

  test("reports seams with no matching marks", async () => {
    const geo = await geometries(
      await makeTiledPdf({ decoration: "border", marks: "circle" }),
    );
    const marks = new Map<number, RegistrationMark[]>();
    for (const g of geo.values()) marks.set(g.page, detectRegistrationMarks(g));
    // Overlap far too small, so marks are too far apart to match.
    const layout = layoutFor(settings(), geo);
    const result = alignByRegistration(layout, marks, 10);
    expect(result.unmatched.length).toBe(4);
    expect(result.offsets.size).toBe(0);
  });
});

describe("export matches the viewer layout", () => {
  async function exported(s: StitchSettings, bytes: Uint8Array) {
    const file = {
      arrayBuffer: async () => bytes.slice().buffer,
    } as unknown as File;
    return savePDF(file, s, {});
  }

  test("pages are drawn where the layout puts them", async () => {
    const bytes = await makeTiledPdf({ decoration: "border", marks: "circle" });
    const geo = await geometries(bytes);
    const s = settings({
      edgeInsets: { horizontal: 72, vertical: 72 },
      trim: { top: MARGIN, right: MARGIN, bottom: MARGIN, left: MARGIN },
      pageOffsets: {
        "2": { x: 4, y: -3, rotation: 0.5 },
        "3": { x: -2, y: 1, rotation: 0 },
      },
    });
    const layout: TileLayout = layoutFor(s, geo);
    const out = await loadPdf(await exported(s, bytes));
    expect(out.numPages).toBe(1);
    const page = await out.getPage(1);
    const outGeo = await loadPageGeometry(page);
    // The output page has a margin around the layout.
    const margin = (outGeo.width - layout.width) / 2;
    expect(outGeo.height - layout.height).toBeCloseTo(2 * margin, 3);
    const outMarks = detectRegistrationMarks(outGeo, 0.5).map((m) => ({
      x: m.x - margin,
      y: m.y - margin,
    }));
    let compared = 0;
    for (const tile of layout.tiles) {
      const m = tileMatrix(tile);
      for (const mark of detectRegistrationMarks(geo.get(tile.page)!)) {
        const expected = applyAffine(m, mark);
        const v = tile.visible;
        if (
          mark.x < v.x ||
          mark.x > v.x + v.width ||
          mark.y < v.y ||
          mark.y > v.y + v.height
        ) {
          continue; // hidden by the trim
        }
        compared++;
        expect(
          outMarks.some(
            (o) =>
              Math.abs(o.x - expected.x) < 0.05 &&
              Math.abs(o.y - expected.y) < 0.05,
          ),
        ).toBe(true);
      }
    }
    expect(compared).toBeGreaterThanOrEqual(4);
  });

  test("old settings export the same tiling as before", async () => {
    const bytes = await makeTiledPdf({ decoration: "border" });
    const geo = await geometries(bytes);
    const s = settings({ edgeInsets: { horizontal: 10, vertical: 0 } });
    const out = await loadPdf(await exported(s, bytes));
    const outGeo = await loadPageGeometry(await out.getPage(1));
    const layout = layoutFor(s, geo);
    expect(layout.width).toBe(2 * PAGE_W - 10);
    const margin = (outGeo.width - layout.width) / 2;
    expect(margin).toBeCloseTo(72, 3);
  });
});

describe("grid guess", () => {
  test("reads common label styles", () => {
    expect(parseTileLabel("A1")).toMatchObject({
      format: "letterNumber",
      first: 1,
      second: 1,
    });
    expect(parseTileLabel("C 12")).toMatchObject({ first: 3, second: 12 });
    expect(parseTileLabel("2-3")).toMatchObject({
      format: "numberPair",
      first: 2,
      second: 3,
    });
    expect(parseTileLabel("Row 2 Col 4")).toMatchObject({
      format: "rowCol",
      first: 2,
      second: 4,
    });
    expect(parseTileLabel("Column 4, Row 2")).toMatchObject({
      first: 2,
      second: 4,
    });
    expect(parseTileLabel("Hem")).toBeNull();
    expect(parseTileLabel("12")).toBeNull();
  });

  const item = (str: string, size = 12, x = 0, y = 0): TextItemLike => ({
    str,
    transform: [size, 0, 0, size, x, y],
    height: size,
  });

  test("builds the grid from labels, with gaps and a skipped cover page", () => {
    const texts = [
      [
        item("Instructions"),
        item("A1", 8),
        item("A2", 8),
        item("B1", 8),
        item("B3", 8),
      ],
      [item("B1", 36), item("A1", 8)],
      [item("A1", 36), item("B1", 8)],
      [item("A2", 36)],
      [item("A3", 36)],
      [item("B3", 36)],
    ];
    const guess = guessGridFromLabels(texts)!;
    expect(guess.method).toBe("labels");
    expect(guess.rows).toBe(2);
    expect(guess.cols).toBe(3);
    expect(guess.grid).toEqual([
      [3, 4, 5],
      [2, 0, 6],
    ]);
    expect(guess.pageRange).toBe("3-5,2,0,6");
    expect(guess.lineCount).toBe(3);
    expect(guess.skippedPages).toEqual([1]);
    const swapped = transposeGuess(guess);
    expect(swapped.grid).toEqual([
      [3, 2],
      [4, 0],
      [5, 6],
    ]);
    expect(swapped.pageRange).toBe("3,2,4,0,5-6");
  });

  test("labels split into pieces are joined", () => {
    // "1-" alone is not a label, but pieces on one line are tried together.
    const guess = guessGridFromLabels([
      [item("1-", 30, 0, 10), item("1", 30, 30, 10)],
      [item("1-2", 30)],
    ]);
    expect(guess?.grid).toEqual([[1, 2]]);
  });

  test("reads labels and a page map from real PDFs", async () => {
    const labelled = await loadPdf(
      await makeTiledPdf({
        decoration: "border",
        labels: ["A1", "A2", "B1", "B2"],
      }),
    );
    const texts: TextItemLike[][] = [];
    for (let p = 1; p <= labelled.numPages; p++) {
      const tc = await (await labelled.getPage(p)).getTextContent();
      texts.push(tc.items.filter((i: any) => "str" in i));
    }
    expect(guessGrid(texts)?.grid).toEqual([
      [1, 2],
      [3, 4],
    ]);

    const mapped = await loadPdf(
      await makeTiledPdf({ decoration: "border", mapPage: true }),
    );
    const mapTexts: TextItemLike[][] = [];
    for (let p = 1; p <= mapped.numPages; p++) {
      const tc = await (await mapped.getPage(p)).getTextContent();
      mapTexts.push(tc.items.filter((i: any) => "str" in i));
    }
    const guess = guessGrid(mapTexts)!;
    expect(guess.method).toBe("map");
    expect(guess.grid).toEqual([
      [2, 3],
      [4, 5],
    ]);
    expect(guess.pageRange).toBe("2-5");
    expect(guess.skippedPages).toEqual([1]);
  });
});
