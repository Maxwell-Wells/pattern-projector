import { describe, expect, it } from "@jest/globals";
import {
  GuideOrientation,
  TableEdge,
  computeGuideLines,
  getDefaultReferenceGuides,
  lineParallelToEdge,
  rulerTicks,
} from "./reference-guides";
import { CM, IN } from "./unit";

const W = 96 * 24;
const H = 96 * 16;

describe("lineParallelToEdge", () => {
  it("offsets inward from each edge", () => {
    expect(lineParallelToEdge(TableEdge.Bottom, 96, W, H)[0].y).toBe(H - 96);
    expect(lineParallelToEdge(TableEdge.Top, 96, W, H)[1]).toEqual({
      x: W,
      y: 96,
    });
    expect(lineParallelToEdge(TableEdge.Right, 10, W, H)[0].x).toBe(W - 10);
    expect(lineParallelToEdge(TableEdge.Left, 10, W, H)[0].x).toBe(10);
  });
});

describe("rulerTicks", () => {
  it("places imperial ticks every 1/4 inch with inch labels", () => {
    const ticks = rulerTicks(TableEdge.Top, W, H, IN);
    expect(ticks).toHaveLength(24 * 4 + 1);
    expect(ticks[1].line[0].x).toBeCloseTo(24);
    const labelled = ticks.filter((t) => t.label);
    expect(labelled).toHaveLength(24);
    expect(labelled[0].label).toBe("1");
    expect(labelled[0].line[0].x).toBeCloseTo(96);
    // ticks point into the mat
    expect(ticks[4].line[1].y).toBeGreaterThan(0);
  });
  it("places metric ticks every cm with labels every 10 cm", () => {
    const w = (96 / 2.54) * 60;
    const ticks = rulerTicks(TableEdge.Right, W, w, CM);
    expect(ticks).toHaveLength(61);
    const labelled = ticks.filter((t) => t.label);
    expect(labelled.map((t) => t.label)).toEqual([
      "10",
      "20",
      "30",
      "40",
      "50",
      "60",
    ]);
    expect(ticks[5].weight).toBe(2);
    expect(ticks[0].line[1].x).toBeLessThan(W);
  });
});

describe("computeGuideLines", () => {
  it("returns nothing by default", () => {
    expect(computeGuideLines(getDefaultReferenceGuides(), W, H, IN)).toEqual(
      [],
    );
  });
  it("includes enabled guides", () => {
    const g = getDefaultReferenceGuides();
    g.selvage.enabled = true;
    g.fold = { enabled: true, orientation: GuideOrientation.Vertical };
    g.custom = [{ orientation: GuideOrientation.Horizontal, position: 300 }];
    const lines = computeGuideLines(g, W, H, IN);
    expect(lines.map((l) => l.kind)).toEqual(["selvage", "fold", "custom"]);
    expect(lines[1].line[0].x).toBe(W / 2);
    expect(lines[2].line[0].y).toBe(300);
    expect(lines[0].label).toBe("SELVAGE");
  });
});
