import { describe, expect, it } from "@jest/globals";
import {
  IDENTITY,
  apply,
  area,
  areaWithHoles,
  arcPoints,
  bounds,
  centroid,
  compose,
  dedupe,
  extendAcross,
  invert,
  isMirrored,
  linePolygonIntersections,
  multiply,
  pointInPolygon,
  pointInShape,
  poleOfInaccessibility,
  rotation,
  rotationOf,
  scaling,
  signedArea,
  simplifyPolygon,
  simplifyPolyline,
  toCssMatrix,
  toPathData,
  translation,
} from "./geometry";

const square = [
  { x: 0, y: 0 },
  { x: 10, y: 0 },
  { x: 10, y: 10 },
  { x: 0, y: 10 },
];

function close(
  a: { x: number; y: number },
  b: { x: number; y: number },
  eps = 1e-6,
) {
  expect(Math.abs(a.x - b.x)).toBeLessThan(eps);
  expect(Math.abs(a.y - b.y)).toBeLessThan(eps);
}

describe("affine", () => {
  it("composes right to left", () => {
    const m = compose(translation(5, 0), scaling(2));
    close(apply(m, { x: 1, y: 1 }), { x: 7, y: 2 });
  });

  it("rotates clockwise on screen", () => {
    close(apply(rotation(90), { x: 1, y: 0 }), { x: 0, y: 1 });
    expect(rotationOf(rotation(30))).toBeCloseTo(30);
  });

  it("inverts", () => {
    const m = compose(translation(3, -2), rotation(33), scaling(-1, 2));
    const p = { x: 4, y: 7 };
    close(apply(invert(m), apply(m, p)), p);
    close(apply(multiply(m, invert(m)), p), p);
  });

  it("detects mirroring", () => {
    expect(isMirrored(scaling(-1, 1))).toBe(true);
    expect(isMirrored(rotation(180))).toBe(false);
    expect(isMirrored(IDENTITY)).toBe(false);
  });

  it("formats CSS matrices", () => {
    expect(toCssMatrix(translation(1, 2))).toBe("matrix(1,0,0,1,1,2)");
  });
});

describe("polygons", () => {
  it("computes area, centroid and bounds", () => {
    expect(area(square)).toBe(100);
    expect(signedArea(square)).toBe(100); // clockwise on screen
    close(centroid(square), { x: 5, y: 5 });
    expect(bounds(square)).toEqual({ x: 0, y: 0, width: 10, height: 10 });
    expect(
      areaWithHoles(square, [
        [
          { x: 1, y: 1 },
          { x: 2, y: 1 },
          { x: 2, y: 2 },
          { x: 1, y: 2 },
        ],
      ]),
    ).toBe(99);
  });

  it("tests points inside polygons with holes", () => {
    expect(pointInPolygon({ x: 5, y: 5 }, square)).toBe(true);
    expect(pointInPolygon({ x: 15, y: 5 }, square)).toBe(false);
    const hole = [
      { x: 4, y: 4 },
      { x: 6, y: 4 },
      { x: 6, y: 6 },
      { x: 4, y: 6 },
    ];
    expect(pointInShape({ x: 5, y: 5 }, square, [hole])).toBe(false);
    expect(pointInShape({ x: 2, y: 2 }, square, [hole])).toBe(true);
  });

  it("finds a label point far from edges in an L shape", () => {
    const l = [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 20 },
      { x: 20, y: 20 },
      { x: 20, y: 100 },
      { x: 0, y: 100 },
    ];
    const { point, distance } = poleOfInaccessibility(l, [], 0.5);
    expect(pointInPolygon(point, l)).toBe(true);
    expect(distance).toBeGreaterThan(9);
  });

  it("simplifies collinear points", () => {
    const line = [
      { x: 0, y: 0 },
      { x: 1, y: 0.01 },
      { x: 2, y: 0 },
      { x: 3, y: 0 },
    ];
    expect(simplifyPolyline(line, 0.1)).toEqual([line[0], line[3]]);
    const dense = [
      { x: 0, y: 0 },
      { x: 5, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 5 },
      { x: 10, y: 10 },
      { x: 5, y: 10 },
      { x: 0, y: 10 },
      { x: 0, y: 5 },
    ];
    const s = simplifyPolygon(dense, 0.1);
    expect(s).toHaveLength(4);
    expect(area(s)).toBeCloseTo(100);
  });

  it("dedupes repeated and closing points", () => {
    expect(
      dedupe([square[0], square[0], square[1], square[2], square[0]]),
    ).toEqual([square[0], square[1], square[2]]);
  });

  it("extends a line across a polygon", () => {
    const ts = linePolygonIntersections(
      [
        { x: 5, y: 4 },
        { x: 5, y: 6 },
      ],
      square,
    );
    expect(ts[0]).toBeCloseTo(-2);
    expect(ts[ts.length - 1]).toBeCloseTo(3);
    const [a, b] = extendAcross(
      [
        { x: 5, y: 4 },
        { x: 5, y: 6 },
      ],
      square,
      1,
    );
    close(a, { x: 5, y: -1 });
    close(b, { x: 5, y: 11 });
  });

  it("builds arcs within the chord error", () => {
    const pts = arcPoints({ x: 0, y: 0 }, 100, 0, 90, 0.25);
    close(pts[0], { x: 100, y: 0 });
    close(pts[pts.length - 1], { x: 0, y: 100 });
    for (let i = 1; i < pts.length; i++) {
      const mid = {
        x: (pts[i].x + pts[i - 1].x) / 2,
        y: (pts[i].y + pts[i - 1].y) / 2,
      };
      expect(100 - Math.hypot(mid.x, mid.y)).toBeLessThan(0.26);
    }
  });

  it("writes path data with holes", () => {
    expect(toPathData(square.slice(0, 3), [square.slice(1)])).toBe(
      "M0 0L10 0L10 10ZM10 0L10 10L0 10Z",
    );
  });
});
