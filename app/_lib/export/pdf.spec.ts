/**
 * @jest-environment node
 */
import { describe, expect, it } from "@jest/globals";
import { PDFDocument, rgb } from "@cantoo/pdf-lib";
// eslint-disable-next-line @typescript-eslint/no-var-requires
const pdfjs = require("pdfjs-dist/legacy/build/pdf.js");
import { buildExportModel, mmToPt } from "./scene";
import { buildTiledPdf, buildTrueScalePdf } from "./pdf";
import { sampleRasterPiece, sampleShapePiece } from "./fixtures";
import { LineDirection } from "../interfaces/stitch-settings";

const opts = { patternScale: 1, sourceName: "pattern.pdf", testSquares: true };

async function load(bytes: Uint8Array) {
  return pdfjs.getDocument({
    data: new Uint8Array(bytes),
    disableFontFace: true,
    verbosity: 0,
    standardFontDataUrl: "node_modules/pdfjs-dist/standard_fonts/",
  }).promise;
}

/** Rectangles (x, y, w, h in pt) drawn by `re` operators on a page. */
async function rectangles(page: any) {
  const list = await page.getOperatorList();
  const OPS = pdfjs.OPS;
  const rects: number[][] = [];
  list.fnArray.forEach((fn: number, i: number) => {
    if (fn !== OPS.constructPath) return;
    const [ops, args] = list.argsArray[i];
    let a = 0;
    for (const o of ops) {
      if (o === OPS.rectangle) rects.push(args.slice(a, a + 4));
      a +=
        o === OPS.rectangle
          ? 4
          : o === OPS.curveTo
            ? 6
            : o === OPS.closePath
              ? 0
              : 2;
    }
  });
  return rects;
}

async function sourcePdf() {
  const doc = await PDFDocument.create();
  const page = doc.addPage([400, 400]);
  page.drawRectangle({
    x: 0,
    y: 0,
    width: 400,
    height: 400,
    color: rgb(0.9, 0.9, 0.5),
  });
  return doc.save();
}

describe("true-scale pdf", () => {
  it("round-trips through pdf.js: page size and 100 mm test square", async () => {
    const model = buildExportModel([sampleShapePiece()], opts);
    const bytes = await buildTrueScalePdf({ model });
    const pdf = await load(bytes);
    expect(pdf.numPages).toBe(1);
    const page = await pdf.getPage(1);
    const [, , w, h] = page.view;
    expect(w).toBeCloseTo(model.width, 1);
    expect(h).toBeCloseTo(model.height, 1);
    const rects = await rectangles(page);
    const sq = rects.find((r) => Math.abs(r[2] - mmToPt(100)) < 0.01);
    expect(sq).toBeDefined();
    expect(Math.abs(sq![3])).toBeCloseTo(mmToPt(100), 2);
    expect((Math.abs(sq![2]) / 72) * 25.4).toBeCloseTo(100, 3);
    expect(
      rects.find((r) => Math.abs(Math.abs(r[2]) - 288) < 0.01),
    ).toBeDefined();
    const text = (await page.getTextContent()).items
      .map((i: any) => i.str)
      .join(" ");
    expect(text).toContain("Source file: pattern.pdf");
    expect(text).toContain("Not for redistribution");
  });

  it("embeds the source page as clipped form content", async () => {
    const model = buildExportModel([sampleRasterPiece()], opts);
    const bytes = await buildTrueScalePdf({
      model,
      source: {
        bytes: await sourcePdf(),
        layers: {},
        stitch: {
          key: "k",
          lineCount: 1,
          edgeInsets: { horizontal: 0, vertical: 0 },
          pageRange: "1",
          lineDirection: LineDirection.Column,
        },
      },
    });
    const doc = await PDFDocument.load(bytes);
    expect(doc.getPageCount()).toBe(1);
    const pdf = await load(bytes);
    const page = await pdf.getPage(1);
    const list = await page.getOperatorList();
    expect(list.fnArray).toContain(pdfjs.OPS.paintFormXObjectBegin);
    expect(list.fnArray).toContain(pdfjs.OPS.eoClip);
  });
});

describe("tiled pdf", () => {
  it("has a map page, a 100 mm test square page and labelled tiles", async () => {
    const big = { ...sampleShapePiece(), name: "Big" };
    big.outline = [
      { x: 0, y: 0 },
      { x: 1200, y: 0 },
      { x: 1200, y: 600 },
      { x: 0, y: 600 },
    ];
    big.anchor = { x: 600, y: 300 };
    const model = buildExportModel([big], opts);
    const r = await buildTiledPdf(
      { model },
      {
        paper: "letter",
        orientation: "portrait",
        marginMm: 12,
        overlapMm: 10,
        skipBlank: true,
      },
    );
    expect(r.plan.tiles.length).toBeGreaterThan(4);
    const pdf = await load(r.bytes);
    expect(pdf.numPages).toBe(2 + r.printed.length);
    const p1 = await pdf.getPage(1);
    expect(p1.view[2]).toBeCloseTo(612, 1);
    const p2 = await pdf.getPage(2);
    const rects = await rectangles(p2);
    expect(rects.some((x) => Math.abs(x[2] - mmToPt(100)) < 0.01)).toBe(true);
    const p3 = await pdf.getPage(3);
    const t = (await p3.getTextContent()).items
      .map((i: any) => i.str)
      .join(" ");
    expect(t).toContain("A1");
  });
});
