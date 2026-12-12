/**
 * @jest-environment node
 */
import { describe, expect, it } from "@jest/globals";
import { rgb } from "@cantoo/pdf-lib";
import {
  correctionFactor,
  detectTestSquare,
  findSquares,
  formatLength,
  formatPercent,
  isTrueScale,
  manualScaleCheck,
  measurement,
  parseMeasurements,
  ScaleCheckResult,
} from "@/_lib/scale-check";
import { detectTestSquareOnPage } from "@/_lib/pdf-analysis";
import { makePdf, openPdfPage } from "@/_lib/__fixtures__/pdf";

const PT_PER_CM = 72 / 2.54;

describe("parseMeasurements", () => {
  it("reads common test square labels", () => {
    const mm = (s: string) => parseMeasurements(s).map((m) => m.mm);
    expect(mm("Test square 1 inch")).toEqual([25.4]);
    expect(mm('1" square')).toEqual([25.4]);
    expect(mm("Check: 10 cm")).toEqual([100]);
    expect(mm("4cm x 4cm")).toEqual([40, 40]);
    expect(mm("10 x 10 cm")).toEqual([100, 100]);
    expect(mm("2,5 cm")).toEqual([25]);
    expect(mm("50mm")).toEqual([50]);
    expect(mm("1 in / 2.54 cm")).toEqual([25.4, 25.4]);
    expect(mm("FRONT cut 2")).toEqual([]);
  });
});

describe("scale math", () => {
  it("reports error and an explicit correction factor", () => {
    const r: ScaleCheckResult = {
      source: "auto",
      nominalSource: "text",
      nominal: measurement(10, "cm"),
      measuredWidthMm: 97,
      measuredHeightMm: 97,
      error: -0.03,
      date: "",
    };
    expect(correctionFactor(r)).toBeCloseTo(100 / 97, 6);
    expect(isTrueScale(-0.03)).toBe(false);
    expect(isTrueScale(0.004)).toBe(true);
    expect(formatPercent(-0.03)).toBe("-3.00%");
    expect(formatLength(100, "cm")).toBe("10.00 cm");
    expect(formatLength(25.4, "in")).toBe("1.00 in");
  });

  it("measures a manual check from two opposite corners", () => {
    // 1 inch at 96 px/in, pattern scale 1.5 => 144 px on the pattern.
    const r = manualScaleCheck(
      { x: 10, y: 20 },
      { x: 154, y: 164 },
      1.5,
      measurement(1, "in"),
    );
    expect(r.measuredWidthMm).toBeCloseTo(25.4);
    expect(r.measuredHeightMm).toBeCloseTo(25.4);
    expect(r.error).toBeCloseTo(0);
    // Reported against the worse axis.
    const skew = manualScaleCheck(
      { x: 0, y: 0 },
      { x: 96, y: 93 },
      1,
      measurement(1, "in"),
    );
    expect(skew.error).toBeCloseTo(93 / 96 - 1);
  });
});

describe("findSquares / detectTestSquare", () => {
  it("ignores rectangles and open paths", () => {
    const sub = (pts: number[], closed: boolean) => ({
      pts,
      closed,
      stroked: true,
      filled: false,
      styleKey: "k",
      bbox: [0, 0, 0, 0] as [number, number, number, number],
    });
    const squares = findSquares(
      [
        sub([0, 0, 50, 0, 50, 50, 0, 50], true),
        sub([0, 0, 80, 0, 80, 50, 0, 50], true),
        sub([0, 0, 50, 0, 50, 50, 0, 50], false),
        // Rhombus with equal sides but no right angles.
        sub([0, 0, 50, 0, 75, 43.3, 25, 43.3], true),
        // Explicitly returns to start instead of closePath.
        sub([100, 100, 150, 100, 150, 150, 100, 150, 100, 100], false),
      ],
      10,
      1000,
    );
    expect(squares.map((s) => [s.cx, s.width])).toEqual([
      [25, 50],
      [125, 50],
    ]);
  });

  it("does not guess without a label", () => {
    const squares = [{ cx: 0, cy: 0, width: 72, height: 72 }];
    expect(detectTestSquare(squares, [], 72 / 25.4)).toBeNull();
    expect(
      detectTestSquare(squares, [{ str: "FRONT", x: 0, y: 0 }], 72 / 25.4),
    ).toBeNull();
  });
});

describe("detectTestSquareOnPage with generated PDFs", () => {
  it("finds a true-scale 1 inch test square", async () => {
    const bytes = await makePdf((page) => {
      // A pattern piece outline that is not the test square.
      page.drawRectangle({
        x: 200,
        y: 300,
        width: 300,
        height: 300,
        borderWidth: 1,
        borderColor: rgb(0, 0, 0),
      });
      page.drawRectangle({
        x: 72,
        y: 72,
        width: 72,
        height: 72,
        borderWidth: 0.5,
        borderColor: rgb(0, 0, 0),
      });
      page.drawText("Test square", { x: 72, y: 150, size: 8 });
      page.drawText("1 inch", { x: 72, y: 160, size: 8 });
    });
    const r = await detectTestSquareOnPage(await openPdfPage(bytes));
    expect(r).not.toBeNull();
    expect(r!.nominal.mm).toBeCloseTo(25.4);
    expect(r!.nominalSource).toBe("text");
    expect(Math.abs(r!.error)).toBeLessThan(1e-6);
    expect(isTrueScale(r!.error)).toBe(true);
    expect(r!.page).toBe(1);
  });

  it("reports a mismatch for a file printed at 97%", async () => {
    const side = 10 * PT_PER_CM * 0.97;
    const bytes = await makePdf((page) => {
      page.drawRectangle({
        x: 100,
        y: 100,
        width: side,
        height: side,
        color: rgb(0.9, 0.9, 0.9),
      });
      page.drawText("10 cm", { x: 120, y: 150, size: 10 });
    });
    const r = await detectTestSquareOnPage(await openPdfPage(bytes));
    expect(r).not.toBeNull();
    expect(r!.nominal.mm).toBe(100);
    expect(r!.error).toBeCloseTo(-0.03, 6);
    expect(isTrueScale(r!.error)).toBe(false);
    expect(correctionFactor({ ...r!, source: "auto", date: "" })).toBeCloseTo(
      1 / 0.97,
      6,
    );
  });

  it("uses a standard size when a label says test square but not its size", async () => {
    const bytes = await makePdf((page) => {
      page.drawRectangle({
        x: 100,
        y: 100,
        width: 4 * PT_PER_CM,
        height: 4 * PT_PER_CM,
        borderWidth: 0.5,
        borderColor: rgb(0, 0, 0),
      });
      page.drawText("TEST SQUARE", { x: 100, y: 230, size: 10 });
    });
    const r = await detectTestSquareOnPage(await openPdfPage(bytes));
    expect(r!.nominalSource).toBe("standard");
    expect(r!.nominal.mm).toBe(40);
  });

  it("returns null when there is no test square", async () => {
    const bytes = await makePdf((page) => {
      page.drawLine({
        start: { x: 10, y: 10 },
        end: { x: 300, y: 300 },
        thickness: 1,
      });
    });
    expect(await detectTestSquareOnPage(await openPdfPage(bytes))).toBeNull();
  });
});

import { locateTile } from "@/_lib/pdf-analysis";

describe("locateTile", () => {
  it("maps pattern points to stitched pages", () => {
    // 2 rows x 3 columns, row by row: pages 1..6, page 5 blank (0).
    const pages = [1, 2, 3, 4, 0, 6];
    expect(locateTile({ x: 150, y: 50 }, pages, 2, 3, false, 100, 100)).toEqual(
      { page: 2, x: 50, y: 50 },
    );
    expect(
      locateTile({ x: 150, y: 150 }, pages, 2, 3, false, 100, 100),
    ).toBeNull();
    // Column flow: index = col * rows + row.
    expect(
      locateTile({ x: 150, y: 150 }, pages, 2, 3, true, 100, 100)!.page,
    ).toBe(4);
    expect(
      locateTile({ x: 350, y: 50 }, pages, 2, 3, false, 100, 100),
    ).toBeNull();
  });
});
