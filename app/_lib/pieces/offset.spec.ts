import { describe, expect, it } from "@jest/globals";
import { Pt } from "./model";
import { area, signedArea } from "./geometry";
import {
  applyDartCap,
  clipHalfPlane,
  cornerPoints,
  detectCorners,
  offsetOutline,
  offsetPolyline,
  offsetUniform,
  rayPolygonHit,
  reflectPoint,
  removeLoops,
  removeSpikes,
  segmentIntersection,
  splitByPath,
  splitEdges,
  turnAngles,
} from "./offset";

const square: Pt[] = [
  { x: 0, y: 0 },
  { x: 10, y: 0 },
  { x: 10, y: 10 },
  { x: 0, y: 10 },
];
const all = (n: number, w: number, extra = {}) =>
  Array.from({ length: n }, () => ({ width: w, ...extra }));

function distToPoly(p: Pt, poly: Pt[]): number {
  return Math.min(
    ...poly.map((a, i) => {
      const b = poly[(i + 1) % poly.length];
      const abx = b.x - a.x;
      const aby = b.y - a.y;
      const t = Math.max(
        0,
        Math.min(
          1,
          ((p.x - a.x) * abx + (p.y - a.y) * aby) / (abx * abx + aby * aby),
        ),
      );
      return Math.hypot(p.x - a.x - abx * t, p.y - a.y - aby * t);
    }),
  );
}

function hasSelfIntersection(poly: Pt[]): boolean {
  const n = poly.length;
  for (let i = 0; i < n; i++)
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      const h = segmentIntersection(
        poly[i],
        poly[(i + 1) % n],
        poly[j],
        poly[(j + 1) % n],
      );
      if (h && h[0] > 1e-6 && h[0] < 1 - 1e-6 && h[1] > 1e-6 && h[1] < 1 - 1e-6)
        return true;
    }
  return false;
}
const near = (poly: Pt[], p: Pt, tol = 0.05) =>
  poly.some((q) => Math.hypot(q.x - p.x, q.y - p.y) < tol);
const distToLine = (p: Pt, a: Pt, b: Pt) =>
  Math.abs((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x)) /
  Math.hypot(b.x - a.x, b.y - a.y);
function circle(r: number, n: number, c: Pt = { x: 0, y: 0 }): Pt[] {
  return Array.from({ length: n }, (_, i) => ({
    x: c.x + r * Math.cos((2 * Math.PI * i) / n),
    y: c.y + r * Math.sin((2 * Math.PI * i) / n),
  }));
}

describe("convex corners", () => {
  it("adds a uniform allowance to a square with mitred corners", () => {
    const r = offsetOutline(square, [0, 1, 2, 3], all(4, 1));
    expect(area(r.polygon)).toBeCloseTo(144, 6);
    expect(near(r.polygon, { x: -1, y: -1 })).toBe(true);
    expect(near(r.polygon, { x: 11, y: 11 })).toBe(true);
    expect(r.cornerPoints).toHaveLength(4);
  });

  it("works for either winding", () => {
    const r = offsetOutline([...square].reverse(), [0, 1, 2, 3], all(4, 1));
    expect(area(r.polygon)).toBeCloseTo(144, 6);
    expect(Math.sign(signedArea(r.polygon))).toBe(-1);
  });

  it("uses a different width per edge", () => {
    // Edge 0 is the top (y = 0): 2; the others 0.5.
    const r = offsetOutline(
      square,
      [0, 1, 2, 3],
      [{ width: 2 }, { width: 0.5 }, { width: 0.5 }, { width: 0.5 }],
    );
    expect(near(r.polygon, { x: -0.5, y: -2 })).toBe(true);
    expect(near(r.polygon, { x: 10.5, y: -2 })).toBe(true);
    expect(near(r.polygon, { x: 10.5, y: 10.5 })).toBe(true);
    expect(area(r.polygon)).toBeCloseTo(11 * 12.5, 6);
  });

  it("extends the neighbour's cut line to a zero-width (fold) edge", () => {
    const r = offsetOutline(
      square,
      [0, 1, 2, 3],
      [
        { width: 1 },
        { width: 1 },
        { width: 1 },
        { width: 0 }, // left edge on the fold
      ],
    );
    expect(near(r.polygon, { x: 0, y: -1 })).toBe(true);
    expect(near(r.polygon, { x: 0, y: 11 })).toBe(true);
    expect(area(r.polygon)).toBeCloseTo(11 * 12, 6);
  });

  it("removes an allowance with a negative width", () => {
    const r = offsetOutline(square, [0, 1, 2, 3], all(4, -1));
    expect(area(r.polygon)).toBeCloseTo(64, 6);
    expect(near(r.polygon, { x: 1, y: 1 })).toBe(true);
  });

  it("mitres obtuse corners exactly", () => {
    // Regular hexagon: the mitred offset is a regular hexagon too.
    const hex = circle(10, 6);
    const r = offsetOutline(hex, [0, 1, 2, 3, 4, 5], all(6, 1));
    const apothem = 10 * Math.cos(Math.PI / 6) + 1;
    const R = apothem / Math.cos(Math.PI / 6);
    expect(r.polygon).toHaveLength(6);
    for (const p of r.polygon) expect(Math.hypot(p.x, p.y)).toBeCloseTo(R, 6);
  });
});

describe("very acute corners", () => {
  // Corner at (100, 0) is about 5.7°.
  const sliver: Pt[] = [
    { x: 0, y: 0 },
    { x: 100, y: 0 },
    { x: 0, y: 10 },
  ];

  it("blunts (squares off) the point at the miter limit on auto", () => {
    const r = offsetOutline(sliver, [0, 1, 2], all(3, 1));
    const tip = { x: 100, y: 0 };
    const far = Math.max(...r.polygon.map((p) => p.x));
    // A naive miter would stick out w / sin(θ/2) ≈ 20 widths.
    expect(far).toBeLessThan(tip.x + 3.2);
    const nearTip = r.polygon.filter(
      (p) => Math.hypot(p.x - tip.x, p.y - tip.y) < 5,
    );
    expect(nearTip.length).toBe(2);
    for (const p of nearTip)
      expect(Math.hypot(p.x - tip.x, p.y - tip.y)).toBeLessThanOrEqual(
        3 * Math.SQRT2 + 1e-6,
      );
    expect(hasSelfIntersection(r.polygon)).toBe(false);
  });

  it("blunt style squares off at one width", () => {
    const pts = cornerPoints(
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      1,
      { x: -Math.cos(0.1), y: Math.sin(0.1) },
      1,
      1,
      "blunt",
    );
    expect(pts).toHaveLength(2);
    // Both points lie on the clip line 1 width from the corner, along the bisector.
    const u = { x: pts[0].x + pts[1].x, y: pts[0].y + pts[1].y };
    const l = Math.hypot(u.x, u.y);
    for (const p of pts) expect((p.x * u.x + p.y * u.y) / l).toBeCloseTo(1, 6);
  });

  it("keeps a full miter for a 60° corner on auto", () => {
    const tri = circle(10, 3);
    const r = offsetOutline(tri, [0, 1, 2], all(3, 1));
    expect(r.polygon).toHaveLength(3);
  });
});

describe("concave corners", () => {
  const L: Pt[] = [
    { x: 0, y: 0 },
    { x: 10, y: 0 },
    { x: 10, y: 5 },
    { x: 5, y: 5 },
    { x: 5, y: 10 },
    { x: 0, y: 10 },
  ];

  it("trims an L-shape's inner corner at the meeting point", () => {
    const r = offsetOutline(L, [0, 1, 2, 3, 4, 5], all(6, 1));
    expect(near(r.polygon, { x: 6, y: 6 })).toBe(true);
    expect(area(r.polygon)).toBeCloseTo(12 * 12 - 5 * 5, 6);
    expect(hasSelfIntersection(r.polygon)).toBe(false);
  });

  it("removes loops when the allowance is wider than a notch", () => {
    // A narrow slot 2 wide, 8 deep; allowance 3 fills it.
    const slot: Pt[] = [
      { x: 0, y: 0 },
      { x: 9, y: 0 },
      { x: 9, y: 8 },
      { x: 11, y: 8 },
      { x: 11, y: 0 },
      { x: 20, y: 0 },
      { x: 20, y: 20 },
      { x: 0, y: 20 },
    ];
    const r = offsetOutline(slot, [0, 1, 2, 3, 4, 5, 6, 7], all(8, 3));
    expect(hasSelfIntersection(r.polygon)).toBe(false);
    expect(Math.sign(signedArea(r.polygon))).toBe(Math.sign(signedArea(slot)));
    // The slot is filled: the top cut line is straight at y = −3.
    expect(r.polygon.every((p) => p.y <= -3 + 1e-6 || p.y > 0)).toBe(true);
  });

  it("insets an L-shape's convex and concave corners", () => {
    const r = offsetOutline(L, [0, 1, 2, 3, 4, 5], all(6, -1));
    expect(near(r.polygon, { x: 4, y: 4 })).toBe(true);
    expect(near(r.polygon, { x: 1, y: 1 })).toBe(true);
    expect(hasSelfIntersection(r.polygon)).toBe(false);
  });
});

describe("curves", () => {
  it("offsets a circle by its radius", () => {
    const c = circle(50, 180);
    expect(detectCorners(c)).toEqual([]);
    const r = offsetOutline(c, [], [{ width: 10 }]);
    for (const p of r.polygon)
      expect(Math.hypot(p.x, p.y)).toBeGreaterThan(59.9);
    for (const p of r.polygon) expect(Math.hypot(p.x, p.y)).toBeLessThan(60.1);
  });

  it("insets a circle", () => {
    const r = offsetOutline(circle(50, 180), [], [{ width: -10 }]);
    for (const p of r.polygon) {
      expect(Math.hypot(p.x, p.y)).toBeGreaterThan(39.9);
      expect(Math.hypot(p.x, p.y)).toBeLessThan(40.1);
    }
  });

  it("keeps an exact distance around a convex corner of a curve with round joins", () => {
    const off = offsetPolyline(
      [
        { x: 0, y: 0 },
        { x: 10, y: 0 },
        { x: 10, y: 10 },
      ],
      2,
      1,
    );
    // Round join around (10, 0) at radius 2.
    const arc = off.filter((p) => p.x > 10 && p.y < 0);
    expect(arc.length).toBeGreaterThan(2);
    for (const p of arc) expect(Math.hypot(p.x - 10, p.y)).toBeCloseTo(2, 6);
  });

  it("removes swallowtails of a tight concave curve", () => {
    // A shape with a concave bite of radius 5 offset by 10.
    const bite = circle(5, 36, { x: 20, y: 0 })
      .filter((p) => p.y >= -1e-9)
      .sort((a, b) => b.x - a.x);
    const shape: Pt[] = [
      { x: 0, y: 0 },
      ...bite.reverse().map((p) => ({ x: p.x, y: p.y })),
      { x: 40, y: 0 },
      { x: 40, y: 40 },
      { x: 0, y: 40 },
    ];
    const o = Math.sign(signedArea(shape));
    const corners = detectCorners(shape);
    const r = offsetOutline(shape, corners, all(corners.length, 10));
    expect(hasSelfIntersection(r.polygon)).toBe(false);
    expect(Math.sign(signedArea(r.polygon))).toBe(o);
    expect(area(r.polygon)).toBeGreaterThan(area(shape));
  });

  it("follows a curved edge between two corners", () => {
    // Half-disc: diameter edge + semicircle (y ≥ 0... drawn y-down).
    const arc = circle(20, 72).filter((p) => p.y >= -1e-9);
    arc.sort((a, b) => b.x - a.x);
    const half = arc; // from (20,0) round to (−20,0)
    const corners = detectCorners(half);
    expect(corners.length).toBe(2);
    const r = offsetOutline(half, corners, all(2, 2));
    // Points on the curved part are at radius 22.
    const curved = r.polygon.filter((p) => p.y > 1);
    for (const p of curved) expect(Math.hypot(p.x, p.y)).toBeGreaterThan(21.9);
    expect(hasSelfIntersection(r.polygon)).toBe(false);
  });
});

describe("traced outlines", () => {
  it("doesn't turn stair-step noise into spikes", () => {
    // Trapezoid whose right side (100,0)→(150,200) is traced as 1-pt stairs.
    const shape: Pt[] = [{ x: 0, y: 0 }];
    for (let y = 0; y < 200; y += 1) {
      const x = 100 + Math.floor((y + 1) / 4);
      shape.push({ x, y }, { x, y: y + 1 });
    }
    shape.push({ x: 150, y: 200 }, { x: 0, y: 200 });
    const clean = shape.filter((p, i) => i === 0 || i >= shape.length - 2);
    clean.splice(1, 0, { x: 100, y: 0 });
    const cs = detectCorners(shape);
    expect(cs.length).toBe(4);
    const r = offsetOutline(shape, cs, all(4, 20));
    const ideal = offsetOutline(clean, [0, 1, 2, 3], all(4, 20)).polygon;
    // Every point is within 1.5 pt of the ideal cut line.
    const worst = Math.max(...r.polygon.map((p) => distToPoly(p, ideal)));

    expect(worst).toBeLessThan(1.5);
    expect(hasSelfIntersection(r.polygon)).toBe(false);
  });
});

describe("traced hem corner", () => {
  it("ignores a jagged, back-tracking traced corner at a folded-back hem", () => {
    // Vertices recorded from an auto-detected skirt: the bottom-left corner
    // zig-zags by ±1.5 pt over ~5 pt and the trace backs up on itself.
    const jag: Pt[] = [
      { x: 61.12, y: 520.88 },
      { x: 61.12, y: 520.5 },
      { x: 60, y: 519.75 },
      { x: 60.75, y: 518.62 },
      { x: 61.12, y: 518.62 },
      { x: 61.12, y: 519.38 },
      { x: 61.5, y: 519.38 },
      { x: 61.5, y: 516.38 },
      { x: 61.12, y: 516.38 },
      { x: 61.12, y: 517.5 },
      { x: 60.75, y: 517.5 },
      { x: 60.75, y: 517.12 },
      { x: 59.62, y: 516.38 },
      { x: 59.62, y: 515.25 },
    ];
    const traced: Pt[] = [
      { x: 120, y: 60 },
      { x: 220, y: 60 },
      { x: 280, y: 520.88 },
      ...jag,
      { x: 70, y: 440 },
    ];
    const clean: Pt[] = [
      { x: 120, y: 60 },
      { x: 220, y: 60 },
      { x: 280, y: 520.88 },
      { x: 60.1, y: 520.88 },
    ];
    const widths = [
      { width: 42 },
      { width: 42 },
      { width: 113, hem: true },
      { width: 42 },
    ];
    const r = offsetOutline(traced, [0, 1, 2, 5], widths);
    const ideal = offsetOutline(clean, [0, 1, 2, 3], widths).polygon;
    const worst = Math.max(...r.polygon.map((p) => distToPoly(p, ideal)));
    expect(worst).toBeLessThan(1.5);
    expect(hasSelfIntersection(r.polygon)).toBe(false);
  });
});

describe("hem fold-back", () => {
  // Flared skirt (y down): waist 10..30 at y = 0, hem 0..40 at y = 100.
  const skirt: Pt[] = [
    { x: 10, y: 0 },
    { x: 30, y: 0 },
    { x: 40, y: 100 },
    { x: 0, y: 100 },
  ];
  const k = Math.sqrt(1.01) * 10; // horizontal distance of a 10 offset

  it("mirrors the side seam cut line about the hem line", () => {
    const r = offsetOutline(
      skirt,
      [0, 1, 2, 3],
      [{ width: 10 }, { width: 10 }, { width: 40, hem: true }, { width: 10 }],
    );
    // Side cut line reaches the hem line...
    expect(near(r.polygon, { x: 40 + k, y: 100 })).toBe(true);
    expect(near(r.polygon, { x: -k, y: 100 })).toBe(true);
    // ...then follows its mirror image down to the hem cut line: x at
    // y = 140 equals the side cut line's x at y = 60.
    expect(near(r.polygon, { x: 36 + k, y: 140 })).toBe(true);
    expect(near(r.polygon, { x: 4 - k, y: 140 })).toBe(true);
    // A naive offset would put the hem corners at x = 44 + k, −4 − k.
    expect(near(r.polygon, { x: 44 + k, y: 140 })).toBe(false);
    expect(hasSelfIntersection(r.polygon)).toBe(false);
  });

  it("fold-back of a tapered trouser leg widens toward the hem fold", () => {
    // Tapered leg: wide at the top, narrow at the hem.
    const leg: Pt[] = [
      { x: 0, y: 0 },
      { x: 40, y: 0 },
      { x: 30, y: 100 },
      { x: 10, y: 100 },
    ];
    const r = offsetOutline(
      leg,
      [0, 1, 2, 3],
      [{ width: 0 }, { width: 0 }, { width: 30, hem: true }, { width: 0 }],
    );
    // Mirror of the side seam: at y = 130 the x equals the side at y = 70.
    expect(near(r.polygon, { x: 33, y: 130 })).toBe(true);
    expect(near(r.polygon, { x: 7, y: 130 })).toBe(true);
  });

  it("can be forced on any corner", () => {
    const pts = cornerPoints(
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      2,
      { x: 0, y: 1 },
      1,
      1,
      "foldA",
    );
    // At a right angle the fold-back equals the miter.
    expect(pts[0].x).toBeCloseTo(1, 6);
    expect(pts[0].y).toBeCloseTo(-2, 6);
  });
});

describe("extended and squared corners", () => {
  it("squareA ends A's allowance perpendicular to A's seam line", () => {
    const c = { x: 0, y: 0 };
    const dA = { x: 1, y: 0 };
    const dB = { x: Math.cos(1.2), y: Math.sin(1.2) }; // turning ≈ 69°
    const pts = cornerPoints(c, dA, 2, dB, 1, 1, "squareA");
    expect(pts).toHaveLength(2);
    const [q2, q1] = pts;
    // q1 lies on A's seam line extended, q2 on A's cut line, q1→q2 ⟂ A.
    expect(q1.y).toBeCloseTo(0, 6);
    expect(q1.x).toBeGreaterThan(0);
    expect(q2.y).toBeCloseTo(-2, 6);
    expect(q2.x).toBeCloseTo(q1.x, 6);
    // q1 is on B's cut line (distance 1 from B's seam line).
    expect(distToLine(q1, c, dB)).toBeCloseTo(1, 6);
  });

  it("squareB mirrors squareA", () => {
    const c = { x: 0, y: 0 };
    const dA = { x: 1, y: 0 };
    const dB = { x: Math.cos(1.2), y: Math.sin(1.2) };
    const [q1, q2] = cornerPoints(c, dA, 2, dB, 1, 1, "squareB");
    expect(distToLine(q1, c, dB)).toBeCloseTo(0, 6);
    expect(q1.y).toBeCloseTo(-2, 6);
    expect(distToLine(q2, c, { x: c.x + dB.x, y: c.y + dB.y })).toBeCloseTo(
      1,
      6,
    );
  });

  it("falls back to a miter on concave corners", () => {
    const pts = cornerPoints(
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      1,
      { x: 0, y: -1 },
      1,
      1,
      "squareA",
    );
    expect(pts).toHaveLength(1);
  });
});

describe("dart caps", () => {
  const rect: Pt[] = [
    { x: -20, y: 0 },
    { x: 20, y: 0 },
    { x: 20, y: 30 },
    { x: -20, y: 30 },
  ];
  const cut = offsetOutline(rect, [0, 1, 2, 3], all(4, 1)).polygon;
  const dart = {
    legA: { x: -1, y: 0 },
    apex: { x: 0, y: 10 },
    legB: { x: 1, y: 0 },
  };

  it("adds a peak whose folded half lies on the pressed side's cut line", () => {
    const capped = applyDartCap(cut, { ...dart, pressToward: "A" })!;
    expect(capped).not.toBeNull();
    const peak = capped.reduce((a, b) => (b.y < a.y ? b : a));
    expect(peak.x).toBeCloseTo(0, 6);
    expect(peak.y).toBeLessThan(-1.1); // points outward
    expect(peak.y).toBeCloseTo(-1.2222, 3);
    // Fold the cap toward A: the peak lands on A's cut line (y = −1).
    const folded = reflectPoint(peak, dart.apex, {
      x: dart.legA.x - dart.apex.x,
      y: dart.legA.y - dart.apex.y,
    });
    expect(folded.y).toBeCloseTo(-1, 6);
    expect(near(capped, { x: -1.1, y: -1 }, 1e-6)).toBe(true);
    expect(near(capped, { x: 1.1, y: -1 }, 1e-6)).toBe(true);
    expect(hasSelfIntersection(capped)).toBe(false);
    expect(area(capped)).toBeGreaterThan(area(cut));
  });

  it("is symmetric when pressed the other way", () => {
    const a = applyDartCap(cut, { ...dart, pressToward: "A" })!;
    const b = applyDartCap(cut, { ...dart, pressToward: "B" })!;
    expect(area(a)).toBeCloseTo(area(b), 6);
  });

  it("works on reversed winding", () => {
    const capped = applyDartCap([...cut].reverse(), {
      ...dart,
      pressToward: "A",
    })!;
    expect(capped).not.toBeNull();
    expect(Math.min(...capped.map((p) => p.y))).toBeCloseTo(-1.2222, 3);
  });

  it("shapes an asymmetric cap on a sloped edge", () => {
    const sloped: Pt[] = [
      { x: -20, y: -4 },
      { x: 20, y: 4 },
      { x: 20, y: 30 },
      { x: -20, y: 30 },
    ];
    const c = offsetOutline(sloped, [0, 1, 2, 3], all(4, 1)).polygon;
    const d = {
      legA: { x: -1, y: -0.2 },
      apex: { x: 0, y: 10 },
      legB: { x: 1, y: 0.2 },
      pressToward: "B" as const,
    };
    const capped = applyDartCap(c, d)!;
    expect(capped).not.toBeNull();
    expect(hasSelfIntersection(capped)).toBe(false);
  });

  it("reports infeasible darts", () => {
    expect(
      applyDartCap(cut, {
        legA: { x: -1, y: 0 },
        apex: { x: 0, y: 10 },
        legB: { x: -1, y: 0 },
        pressToward: "A",
      }),
    ).toBeNull();
  });
});

describe("corner detection and edges", () => {
  function subdivided(poly: Pt[], k: number, noise = 0): Pt[] {
    const out: Pt[] = [];
    let seed = 1;
    const rnd = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647 - 0.5;
    };
    poly.forEach((a, i) => {
      const b = poly[(i + 1) % poly.length];
      for (let j = 0; j < k; j++) {
        const t = j / k;
        const jitter = j === 0 ? 0 : noise;
        out.push({
          x: a.x + (b.x - a.x) * t + rnd() * jitter,
          y: a.y + (b.y - a.y) * t + rnd() * jitter,
        });
      }
    });
    return out;
  }

  it("finds the corners of a subdivided square", () => {
    const big = square.map((p) => ({ x: p.x * 20, y: p.y * 20 }));
    const s = subdivided(big, 10);
    expect(detectCorners(s)).toEqual([0, 10, 20, 30]);
  });

  it("ignores jitter of a traced outline", () => {
    const big = square.map((p) => ({ x: p.x * 20, y: p.y * 20 }));
    const s = subdivided(big, 40, 0.4);
    const cs = detectCorners(s);
    expect(cs.length).toBe(4);
    for (const [i, c] of cs.entries())
      expect(Math.abs(c - i * 40)).toBeLessThanOrEqual(1);
  });

  it("turn angles are 90 at the square's corners", () => {
    expect(turnAngles(square, 0).map(Math.round)).toEqual([90, 90, 90, 90]);
  });

  it("splits into edges that share corner points", () => {
    const e = splitEdges(square, [1, 3]);
    expect(e).toHaveLength(2);
    expect(e[0]).toEqual([square[1], square[2], square[3]]);
    expect(e[1]).toEqual([square[3], square[0], square[1]]);
    expect(splitEdges(square, [])).toHaveLength(1);
  });
});

describe("splitting and clipping", () => {
  it("splits a square along a path", () => {
    const r = splitByPath(square, [
      { x: -5, y: 5 },
      { x: 15, y: 5 },
    ])!;
    expect(r).not.toBeNull();
    expect(area(r[0])).toBeCloseTo(50, 6);
    expect(area(r[1])).toBeCloseTo(50, 6);
  });

  it("splits along a bent path", () => {
    const r = splitByPath(square, [
      { x: -1, y: 2 },
      { x: 5, y: 8 },
      { x: 11, y: 2 },
    ])!;
    expect(area(r[0]) + area(r[1])).toBeCloseTo(100, 6);
  });

  it("returns null when the path doesn't cross", () => {
    expect(
      splitByPath(square, [
        { x: 2, y: 2 },
        { x: 3, y: 3 },
      ]),
    ).toBeNull();
  });

  it("clips to a half-plane", () => {
    const c = clipHalfPlane(square, { x: 0, y: 4 }, { x: -1, y: 0 });
    // cross((-1,0), (x, y−4)) = −(y − 4) ≥ 0 → y ≤ 4
    expect(area(c)).toBeCloseTo(40, 6);
  });

  it("finds ray hits", () => {
    const h = rayPolygonHit({ x: 5, y: 5 }, { x: 1, y: 0 }, square)!;
    expect(h.point.x).toBeCloseTo(10, 6);
  });

  it("removes a figure-eight's wrong-way loop", () => {
    const eight: Pt[] = [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 10 },
      { x: 12, y: 12 },
      { x: 12, y: 8 },
      { x: 8, y: 12 },
      { x: 0, y: 10 },
    ];
    const o = signedArea(square) > 0 ? 1 : -1;
    const r = removeLoops(eight, o);
    expect(hasSelfIntersection(r)).toBe(false);
  });

  it("removes zero-width spikes", () => {
    const sq: Pt[] = [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 10 },
      { x: 10, y: 30 },
      { x: 10, y: 20 },
      { x: 10, y: 10 },
      { x: 0, y: 10 },
    ];
    const r = removeSpikes(sq);
    expect(r.length).toBe(4);
    expect(Math.abs(signedArea(r))).toBeCloseTo(100, 9);
    expect(Math.max(...r.map((p) => p.y))).toBe(10);
  });

  it("uniform offset helper", () => {
    expect(area(offsetUniform(square, 2))).toBeCloseTo(196, 6);
  });
});
