/**
 * @jest-environment node
 */
import { describe, expect, it } from "@jest/globals";
import { cmyk, rgb } from "@cantoo/pdf-lib";
import {
  dashKind,
  extractPageGeometry,
  hitTestStyle,
  mergeStyles,
  normalizeColor,
  normalizeDash,
  PDF_OPS,
  styleKey,
} from "@/_lib/line-styles";
import { getPageGeometry } from "@/_lib/pdf-analysis";
import { patchContextForStyles } from "@/_lib/size-isolation";
import { makePdf, openPdfPage } from "@/_lib/__fixtures__/pdf";

async function geometryOf(bytes: Uint8Array) {
  return getPageGeometry(await openPdfPage(bytes));
}

describe("styleKey", () => {
  it("normalises colour, width and dash", () => {
    expect(styleKey("#FF0000", 0.50001, [3])).toBe("#ff0000|0.5|3,3");
    expect(styleKey("#000000", 0, [])).toBe("#000000|1|");
  });

  it("treats all-zero or negative dashes as solid", () => {
    expect(normalizeDash([0, 0])).toEqual([]);
    expect(normalizeDash([-1, 2])).toEqual([]);
  });

  it("parses css colours", () => {
    expect(normalizeColor("rgb(255, 0, 16)")).toBe("#ff0010");
    expect(normalizeColor("#abc")).toBe("#aabbcc");
    expect(normalizeColor("none")).toBeNull();
  });

  it("describes dash kinds", () => {
    expect(dashKind([], 1)).toBe("solid");
    expect(dashKind([6, 3], 1)).toBe("dashed");
    expect(dashKind([1, 2], 1)).toBe("dotted");
    expect(dashKind([6, 2, 1, 2], 1)).toBe("dashDot");
  });
});

describe("extractPageGeometry from pdf.js operator lists", () => {
  it("collects distinct stroke styles with counts (RGB, CMYK, dashes, widths)", async () => {
    const bytes = await makePdf((page) => {
      // Size 10: red, solid, 0.5 pt, three lines.
      for (const y of [100, 200, 300]) {
        page.drawLine({
          start: { x: 50, y },
          end: { x: 400, y },
          thickness: 0.5,
          color: rgb(1, 0, 0),
        });
      }
      // Size 12: CMYK magenta, dashed.
      page.drawLine({
        start: { x: 50, y: 110 },
        end: { x: 400, y: 110 },
        thickness: 0.5,
        color: cmyk(0, 1, 0, 0),
        dashArray: [6, 3],
      });
      // Size 14: black, 1.5 pt.
      page.drawLine({
        start: { x: 50, y: 120 },
        end: { x: 400, y: 120 },
        thickness: 1.5,
        color: rgb(0, 0, 0),
      });
      // Text is not a stroke.
      page.drawText("FRONT cut 2", { x: 60, y: 500, size: 12 });
    });
    const g = await geometryOf(bytes);
    const byKey = Object.fromEntries(g.styles.map((s) => [s.key, s]));
    expect(Object.keys(byKey)).toHaveLength(3);
    expect(byKey["#ff0000|0.5|"].count).toBe(3);
    expect(byKey["#000000|1.5|"].count).toBe(1);
    const magenta = g.styles.find((s) => s.dash.length > 0)!;
    expect(magenta.dash).toEqual([6, 3]);
    expect(magenta.count).toBe(1);
    // pdf.js converts CMYK to RGB; magenta stays clearly magenta.
    const [r, gg, b] = [1, 3, 5].map((i) =>
      parseInt(magenta.color.slice(i, i + 2), 16),
    );
    expect(r).toBeGreaterThan(200);
    expect(gg).toBeLessThan(100);
    expect(b).toBeGreaterThan(100);
  });

  it("maps geometry to page space through form XObjects", async () => {
    const inner = await makePdf(
      (page) => {
        page.drawLine({
          start: { x: 0, y: 0 },
          end: { x: 100, y: 0 },
          thickness: 1,
          color: rgb(0, 0, 1),
        });
      },
      [200, 200],
    );
    const bytes = await makePdf(async (page, doc) => {
      const [embedded] = await doc.embedPdf(inner);
      page.drawPage(embedded, { x: 300, y: 400 });
    });
    const g = await geometryOf(bytes);
    const blue = g.subpaths.find((s) => s.styleKey === "#0000ff|1|")!;
    expect(blue).toBeDefined();
    expect(blue.bbox[0]).toBeCloseTo(300);
    expect(blue.bbox[1]).toBeCloseTo(400);
    expect(blue.bbox[2]).toBeCloseTo(400);
  });

  it("hit-tests the nearest stroked line", async () => {
    const bytes = await makePdf((page) => {
      page.drawLine({
        start: { x: 50, y: 100 },
        end: { x: 400, y: 100 },
        color: rgb(1, 0, 0),
        thickness: 1,
      });
      page.drawLine({
        start: { x: 50, y: 104 },
        end: { x: 400, y: 104 },
        color: rgb(0, 0, 1),
        thickness: 1,
      });
    });
    const g = await geometryOf(bytes);
    expect(hitTestStyle(g.subpaths, 200, 100.5, 3)).toBe("#ff0000|1|");
    expect(hitTestStyle(g.subpaths, 200, 103.5, 3)).toBe("#0000ff|1|");
    expect(hitTestStyle(g.subpaths, 200, 150, 3)).toBeNull();
  });

  it("handles rectangles, curves, graphics state and restores", () => {
    const g = extractPageGeometry({
      fnArray: [
        PDF_OPS.save,
        PDF_OPS.setGState,
        PDF_OPS.setStrokeRGBColor,
        PDF_OPS.transform,
        PDF_OPS.constructPath,
        PDF_OPS.stroke,
        PDF_OPS.restore,
        PDF_OPS.constructPath,
        PDF_OPS.stroke,
      ],
      argsArray: [
        null,
        [
          [
            ["LW", 2],
            ["D", [[4, 1], 0]],
          ],
        ],
        [0, 128, 0],
        [2, 0, 0, 2, 10, 10],
        [[PDF_OPS.rectangle], [0, 0, 5, 5], []],
        null,
        null,
        [
          [PDF_OPS.moveTo, PDF_OPS.curveTo],
          [0, 0, 0, 10, 10, 10, 10, 0],
          [],
        ],
        null,
      ],
    });
    expect(g.styles.map((s) => s.key).sort()).toEqual([
      "#000000|1|",
      "#008000|2|4,1",
    ]);
    const rect = g.subpaths[0];
    expect(rect.closed).toBe(true);
    expect(rect.bbox).toEqual([10, 10, 20, 20]);
    const curve = g.subpaths[1];
    expect(curve.pts.length).toBe(2 + 8 * 2);
    expect(curve.bbox[3]).toBeCloseTo(7.5);
  });

  it("merges styles across pages", () => {
    const a = { key: "k", color: "#000000", width: 1, dash: [], count: 2 };
    const b = { key: "j", color: "#ff0000", width: 1, dash: [], count: 5 };
    const merged = mergeStyles([[a], [{ ...a, count: 1 }, b]]);
    expect(merged.map((s) => [s.key, s.count])).toEqual([
      ["j", 5],
      ["k", 3],
    ]);
  });
});

describe("patchContextForStyles", () => {
  function fakeCtx() {
    let dash: number[] = [];
    const strokes: { style: string; width: number; alpha: number }[] = [];
    const ctx: any = {
      strokeStyle: "#000000",
      lineWidth: 1,
      globalAlpha: 1,
      stroke() {
        strokes.push({
          style: this.strokeStyle,
          width: this.lineWidth,
          alpha: this.globalAlpha,
        });
      },
      scale() {},
      restore() {},
      setLineDash(d: number[]) {
        dash = d;
      },
      getLineDash() {
        return dash;
      },
      getTransform() {
        return { a: 4, b: 0, c: 0, d: 4 };
      },
    };
    return { ctx, strokes };
  }

  it("hides, ghosts and highlights strokes by style key", () => {
    const { ctx, strokes } = fakeCtx();
    const rules = {
      rule: (key: string) =>
        key === "#ff0000|1|"
          ? ("highlight" as const)
          : key === "#0000ff|1|"
            ? ("hide" as const)
            : ("ghost" as const),
      ghostLevel: 0.25,
      highlightColor: "#00ff00",
      highlightMinPx: 3,
    };
    patchContextForStyles(ctx, () => rules);
    ctx.strokeStyle = "#ff0000";
    ctx.stroke();
    ctx.strokeStyle = "#0000ff";
    ctx.stroke();
    ctx.strokeStyle = "#000000";
    ctx.stroke();
    expect(strokes).toEqual([
      { style: "#00ff00", width: 2, alpha: 1 },
      { style: "#000000", width: 1, alpha: 0.25 },
    ]);
    // State is restored after a restyled stroke.
    expect(ctx.globalAlpha).toBe(1);
    expect(ctx.lineWidth).toBe(1);
  });

  it("undoes pdf.js thin-line rescaling of dashes when matching", () => {
    const { ctx, strokes } = fakeCtx();
    const seen: string[] = [];
    patchContextForStyles(ctx, () => ({
      rule: (key: string) => {
        seen.push(key);
        return "show";
      },
      ghostLevel: 0.2,
      highlightColor: "#00ff00",
      highlightMinPx: 3,
    }));
    ctx.setLineDash([6, 3]);
    // As pdf.js rescaleAndStroke does for hairlines:
    const dashes = ctx.getLineDash();
    ctx.scale(3, 3);
    ctx.setLineDash(dashes.map((x: number) => x / 3));
    ctx.stroke();
    ctx.restore();
    ctx.setLineDash([6, 3]);
    ctx.stroke();
    expect(seen).toEqual(["#000000|1|6,3", "#000000|1|6,3"]);
    expect(strokes).toHaveLength(2);
  });
});
