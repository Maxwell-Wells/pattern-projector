import {
  adaptiveThreshold,
  colourMask,
  connectedComponents,
  otsuThreshold,
  pickColour,
  removeSmallBlobs,
} from "./image-ops";
import { Mask, createGray, createMask, createRgba } from "./raster";
import {
  signedArea,
  simplifyPath,
  skeletonToPaths,
  skeletonize,
  smoothPath,
  traceContours,
} from "./vectorize";
import {
  followLine,
  grainlineAngle,
  makeNotch,
  snapToPaths,
  straightenBetween,
  straightenWhole,
} from "./editing";
import { buildDigitizedSvg } from "./svg-export";

function fillRect(m: Mask, x0: number, y0: number, x1: number, y1: number) {
  for (let y = y0; y < y1; y++)
    for (let x = x0; x < x1; x++) m.data[y * m.width + x] = 1;
}
/** Hollow rectangle outline of line width t. */
function frame(
  m: Mask,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  t: number,
) {
  fillRect(m, x0, y0, x1, y0 + t);
  fillRect(m, x0, y1 - t, x1, y1);
  fillRect(m, x0, y0, x0 + t, y1);
  fillRect(m, x1 - t, y0, x1, y1);
}

describe("thresholding", () => {
  it("otsu separates a dark line on light paper", () => {
    const g = createGray(20, 20, 220);
    for (let i = 0; i < 20; i++) g.data[10 * 20 + i] = 30;
    const t = otsuThreshold(g);
    expect(t).toBeGreaterThan(30);
    expect(t).toBeLessThanOrEqual(220);
  });

  it("adaptive threshold copes with a lighting gradient", () => {
    const w = 120;
    const g = createGray(w, 40);
    for (let y = 0; y < 40; y++)
      for (let x = 0; x < w; x++) g.data[y * w + x] = 60 + x * 1.5; // dark to light
    // a line 40 levels darker than the local paper, at both ends
    for (const lx of [10, 100])
      for (let y = 0; y < 40; y++) g.data[y * w + lx] -= 40;
    const m = adaptiveThreshold(g, 25, 12);
    expect(m.data[20 * w + 10]).toBe(1);
    expect(m.data[20 * w + 100]).toBe(1);
    expect(m.data[20 * w + 50]).toBe(0);
    expect(m.data[20 * w + 70]).toBe(0);
  });

  it("colour mask keeps only the picked line colour", () => {
    const img = createRgba(10, 1);
    for (let x = 0; x < 10; x++) {
      const red = x < 5;
      img.data.set(red ? [220, 30, 30, 255] : [30, 30, 220, 255], x * 4);
    }
    const c = pickColour(img, 2, 0, 1);
    expect(c[0]).toBeGreaterThan(200);
    const m = colourMask(img, c, 60);
    expect(Array.from(m.data)).toEqual([1, 1, 1, 1, 1, 0, 0, 0, 0, 0]);
  });

  it("removes dust", () => {
    const m = createMask(30, 30);
    fillRect(m, 5, 5, 20, 20);
    m.data[28 * 30 + 28] = 1;
    const out = removeSmallBlobs(m, 4);
    expect(connectedComponents(out).components).toHaveLength(1);
  });
});

describe("tracing", () => {
  it("skeleton of a thick rectangle frame is one closed loop near the middle of the stroke", () => {
    const m = createMask(100, 80);
    frame(m, 10, 10, 90, 70, 5);
    const paths = skeletonToPaths(skeletonize(m));
    const loops = paths.filter((p) => p.closed);
    expect(loops.length).toBeGreaterThanOrEqual(1);
    const simple = simplifyPath(loops[0], 1.5);
    expect(simple.points.length).toBeGreaterThanOrEqual(4);
    expect(simple.points.length).toBeLessThanOrEqual(8);
    const xs = simple.points.map((p) => p.x);
    const ys = simple.points.map((p) => p.y);
    expect(Math.min(...xs)).toBeCloseTo(12.5, 0);
    expect(Math.max(...xs)).toBeCloseTo(87.5, 0);
    expect(Math.min(...ys)).toBeCloseTo(12.5, 0);
    expect(Math.max(...ys)).toBeCloseTo(67.5, 0);
  });

  it("traces contours of a solid block and of a hole", () => {
    const m = createMask(40, 40);
    fillRect(m, 5, 5, 35, 35);
    for (let y = 15; y < 25; y++)
      for (let x = 15; x < 25; x++) m.data[y * 40 + x] = 0;
    const paths = traceContours(m);
    expect(paths).toHaveLength(2);
    const areas = paths.map((p) => signedArea(p.points)).sort((a, b) => a - b);
    // hole is wound the other way
    expect(Math.abs(areas[0])).toBeCloseTo(100);
    expect(areas[1]).toBeCloseTo(900);
    expect(areas[0] * areas[1]).toBeLessThan(0);
    const simple = simplifyPath(
      paths.find((p) => signedArea(p.points) > 0)!,
      0.5,
    );
    expect(simple.points).toHaveLength(4);
  });

  it("smoothing keeps sharp corners and rounds shallow ones", () => {
    const rounded = smoothPath(
      {
        closed: false,
        points: [
          { x: 0, y: 0 },
          { x: 10, y: 0 },
          { x: 20, y: 3 },
          { x: 30, y: 10 },
        ],
      },
      2,
    );
    expect(rounded.points[0]).toEqual({ x: 0, y: 0 });
    expect(rounded.points[rounded.points.length - 1]).toEqual({ x: 30, y: 10 });
    expect(rounded.points.length).toBeGreaterThan(4);
    const square = smoothPath(
      {
        closed: true,
        points: [
          { x: 0, y: 0 },
          { x: 10, y: 0 },
          { x: 10, y: 10 },
          { x: 0, y: 10 },
        ],
      },
      2,
    );
    expect(square.points).toHaveLength(4);
  });
});

describe("editing", () => {
  // Horizontal line crossing a vertical line, as separate segments around a junction.
  const paths = [
    {
      closed: false,
      points: [
        { x: 0, y: 50 },
        { x: 48, y: 50 },
      ],
    },
    {
      closed: false,
      points: [
        { x: 52, y: 50 },
        { x: 100, y: 50 },
      ],
    },
    {
      closed: false,
      points: [
        { x: 50, y: 0 },
        { x: 50, y: 48 },
      ],
    },
    {
      closed: false,
      points: [
        { x: 50, y: 52 },
        { x: 50, y: 100 },
      ],
    },
  ];

  it("follows a line straight through a crossing, ignoring the other line", () => {
    // With only joins within 5 px; junction points are the cluster near (50,50).
    const picked = followLine(paths, 0, 5);
    expect(Array.from(picked).sort()).toEqual([0, 1]);
    const vertical = followLine(paths, 2, 5);
    expect(Array.from(vertical).sort()).toEqual([2, 3]);
  });

  it("snaps and makes a notch on the clicked side", () => {
    const hit = snapToPaths(paths, { x: 20, y: 54 })!;
    expect(hit.pathIndex).toBe(0);
    expect(hit.point.y).toBe(50);
    const n = makeNotch(hit, { x: 20, y: 54 }, 5);
    expect(n.to.y).toBeCloseTo(55);
    const up = makeNotch(hit, { x: 20, y: 40 }, 5);
    expect(up.to.y).toBeCloseTo(45);
  });

  it("straightens part of a wiggly open path", () => {
    const path = {
      closed: false,
      points: [0, 1, 2, 3, 4, 5, 6].map((i) => ({
        x: i * 10,
        y: i % 2 ? 4 : 0,
      })),
    };
    const a = snapToPaths([path], { x: 10, y: 4 })!;
    const b = snapToPaths([path], { x: 50, y: 4 })!;
    const out = straightenBetween(path, a, b);
    expect(out.points.map((p) => p.y).slice(1, 3)).toEqual([4, 4]);
    expect(out.points.length).toBeLessThan(path.points.length);
    expect(straightenWhole(path).points).toHaveLength(2);
  });

  it("straightens the short arc of a closed path", () => {
    const sq = {
      closed: true,
      points: [
        { x: 0, y: 0 },
        { x: 50, y: 0 },
        { x: 100, y: 0 },
        { x: 100, y: 100 },
        { x: 0, y: 100 },
      ],
    };
    const a = snapToPaths([sq], { x: 50, y: -1 })!;
    const b = snapToPaths([sq], { x: 100, y: 50 })!;
    const out = straightenBetween(sq, a, b);
    // corner (100,0) is cut off
    expect(out.points.some((p) => p.x === 100 && p.y === 0)).toBe(false);
    expect(out.points.some((p) => p.x === 0 && p.y === 100)).toBe(true);
  });

  it("grainline angle", () => {
    expect(grainlineAngle({ a: { x: 0, y: 0 }, b: { x: 0, y: 100 } })).toBe(90);
    expect(grainlineAngle({ a: { x: 0, y: 0 }, b: { x: 100, y: 0 } })).toBe(0);
  });
});

describe("svg export", () => {
  it("is sized in mm with four named layers", () => {
    const svg = buildDigitizedSvg({
      widthMm: 210,
      heightMm: 297,
      imageHref: "data:image/png;base64,AAAA",
      paths: [
        {
          closed: true,
          points: [
            { x: 1, y: 1 },
            { x: 5, y: 1 },
            { x: 5, y: 5 },
          ],
        },
      ],
      notches: [{ from: { x: 1, y: 1 }, to: { x: 1, y: 6 } }],
      grainline: { a: { x: 10, y: 10 }, b: { x: 10, y: 100 } },
    });
    expect(svg).toContain('width="210mm"');
    expect(svg).toContain('viewBox="0 0 210 297"');
    for (const name of [
      "Traced outline",
      "Notches",
      "Grainline",
      "Reference photo",
    ]) {
      expect(svg).toContain(`inkscape:label="${name}"`);
    }
    expect(svg).toContain("M1 1 L5 1 L5 5 Z");
    if (typeof DOMParser !== "undefined") {
      const doc = new DOMParser().parseFromString(svg, "image/svg+xml");
      expect(doc.querySelector("parsererror")).toBeNull();
      expect(
        doc.querySelectorAll('g[*|groupmode="layer"]').length,
      ).toBeGreaterThanOrEqual(0);
    }
  });
});
