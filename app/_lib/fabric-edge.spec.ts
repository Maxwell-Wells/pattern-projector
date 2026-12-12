import { describe, expect, it } from "@jest/globals";
import {
  alignParallelToEdge,
  clipInfiniteLine,
  edgeSkewDeg,
  fitEdge,
  footOnLine,
  grainEdgeDistances,
  isParallelWithin,
  signedDistanceToLine,
} from "./fabric-edge";
import { angleDeg, transformLine } from "./geometry";
import { Line } from "./interfaces/line";
import { isRigid } from "./rigid-transform";

describe("fitEdge", () => {
  it("fits a line through 2 points, oriented first to last", () => {
    const { line, maxDeviation } = fitEdge([
      { x: 100, y: 50 },
      { x: 10, y: 50 },
    ]);
    expect(line[0].x).toBeCloseTo(100);
    expect(line[1].x).toBeCloseTo(10);
    expect(line[0].y).toBeCloseTo(50);
    expect(maxDeviation).toBeCloseTo(0);
  });

  it("reports how wavy an edge is without bending the line", () => {
    const { line, maxDeviation } = fitEdge([
      { x: 0, y: 0 },
      { x: 50, y: 4 },
      { x: 100, y: 0 },
    ]);
    expect(angleDeg(line)).toBeCloseTo(0);
    expect(maxDeviation).toBeGreaterThan(2);
    expect(maxDeviation).toBeLessThan(3);
  });

  it("handles vertical edges", () => {
    const { line } = fitEdge([
      { x: 20, y: 0 },
      { x: 20, y: 300 },
    ]);
    expect(line[0].x).toBeCloseTo(20);
    expect(line[1].y).toBeCloseTo(300);
  });

  it("rejects too few or coincident points", () => {
    expect(() => fitEdge([{ x: 0, y: 0 }])).toThrow();
    expect(() =>
      fitEdge([
        { x: 1, y: 1 },
        { x: 1, y: 1 },
      ]),
    ).toThrow();
  });
});

describe("distances", () => {
  const edge: Line = [
    { x: 0, y: 100 },
    { x: 1000, y: 100 },
  ];

  it("measures signed perpendicular distance", () => {
    expect(signedDistanceToLine(edge, { x: 500, y: 140 })).toBeCloseTo(40);
    expect(signedDistanceToLine(edge, { x: -500, y: 60 })).toBeCloseTo(-40);
    const foot = footOnLine(edge, { x: 12, y: 300 });
    expect(foot.x).toBeCloseTo(12);
    expect(foot.y).toBeCloseTo(100);
  });

  it("measures both grainline ends", () => {
    const d = grainEdgeDistances(
      [
        { x: 100, y: 200 },
        { x: 600, y: 210 },
      ],
      edge,
    );
    expect(d.start).toBeCloseTo(100);
    expect(d.end).toBeCloseTo(110);
    expect(d.difference).toBeCloseTo(10);
    expect(d.crossesEdge).toBe(false);
    expect(isParallelWithin(d, 3.78)).toBe(false);
    expect(isParallelWithin(d, 10)).toBe(true);
  });

  it("detects a grainline crossing the edge", () => {
    const d = grainEdgeDistances(
      [
        { x: 0, y: 99 },
        { x: 100, y: 101 },
      ],
      edge,
    );
    expect(d.crossesEdge).toBe(true);
    expect(isParallelWithin(d, 10)).toBe(false);
  });
});

describe("alignParallelToEdge", () => {
  const edge: Line = [
    { x: 0, y: 0 },
    { x: 1000, y: 20 },
  ];
  const grain: Line = [
    { x: 100, y: 300 },
    { x: 500, y: 250 },
  ];

  it("rotates the grainline parallel, keeping its midpoint", () => {
    const m = alignParallelToEdge(grain, edge, null);
    expect(isRigid(m)).toBe(true);
    const g = transformLine(grain, m);
    const d = grainEdgeDistances(g, edge);
    expect(d.difference).toBeCloseTo(0);
    expect((g[0].x + g[1].x) / 2).toBeCloseTo(300);
    expect((g[0].y + g[1].y) / 2).toBeCloseTo(275);
    // Direction preserved (no 180° flip)
    expect(g[1].x).toBeGreaterThan(g[0].x);
  });

  it("moves the grainline to the requested offset on its current side", () => {
    const m = alignParallelToEdge(grain, edge, 96);
    const g = transformLine(grain, m);
    expect(signedDistanceToLine(edge, g[0])).toBeCloseTo(96);
    expect(signedDistanceToLine(edge, g[1])).toBeCloseTo(96);
  });

  it("chooses the smallest rotation for a reversed grainline", () => {
    const reversed: Line = [grain[1], grain[0]];
    const g = transformLine(reversed, alignParallelToEdge(reversed, edge, 50));
    expect(g[1].x).toBeLessThan(g[0].x);
    expect(signedDistanceToLine(edge, g[0])).toBeCloseTo(50);
  });

  it("keeps the grainline on the negative side if it is there", () => {
    const above: Line = [
      { x: 100, y: -300 },
      { x: 500, y: -310 },
    ];
    const g = transformLine(above, alignParallelToEdge(above, edge, 10));
    expect(signedDistanceToLine(edge, g[0])).toBeCloseTo(-10);
    expect(signedDistanceToLine(edge, g[1])).toBeCloseTo(-10);
  });
});

describe("edgeSkewDeg", () => {
  it("measures skew to the nearest table axis", () => {
    expect(
      edgeSkewDeg([
        { x: 0, y: 0 },
        { x: 100, y: 0 },
      ]),
    ).toBeCloseTo(0);
    expect(
      edgeSkewDeg([
        { x: 0, y: 0 },
        { x: -100, y: 0 },
      ]),
    ).toBeCloseTo(0);
    expect(
      edgeSkewDeg([
        { x: 0, y: 0 },
        { x: 2, y: 100 },
      ]),
    ).toBeCloseTo(-1.1458, 3);
    expect(
      edgeSkewDeg([
        { x: 0, y: 0 },
        { x: 100, y: 2 },
      ]),
    ).toBeCloseTo(1.1458, 3);
  });
});

describe("clipInfiniteLine", () => {
  const rect = { minX: 0, minY: 0, maxX: 100, maxY: 50 };
  it("extends a short segment to the rectangle", () => {
    const l = clipInfiniteLine(
      [
        { x: 40, y: 25 },
        { x: 41, y: 25 },
      ],
      rect,
    );
    expect(l).not.toBeNull();
    expect(l![0].x).toBeCloseTo(0);
    expect(l![1].x).toBeCloseTo(100);
  });
  it("returns null for lines that miss", () => {
    expect(
      clipInfiniteLine(
        [
          { x: 0, y: 80 },
          { x: 10, y: 80 },
        ],
        rect,
      ),
    ).toBeNull();
  });
  it("clips diagonal lines", () => {
    const l = clipInfiniteLine(
      [
        { x: 0, y: 0 },
        { x: 1, y: 1 },
      ],
      rect,
    )!;
    expect(l[0]).toEqual({ x: 0, y: 0 });
    expect(l[1].x).toBeCloseTo(50);
    expect(l[1].y).toBeCloseTo(50);
  });
});
