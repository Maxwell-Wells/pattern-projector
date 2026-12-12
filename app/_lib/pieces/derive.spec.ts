import { describe, expect, it } from "@jest/globals";
import { Material, MirrorRule, Piece, Pt } from "./model";
import { area, bounds } from "./geometry";
import { createRasterPiece, createShapePiece } from "./create";
import { defaultEdgeSpec, newSeamSpec } from "./seam";
import {
  acknowledgeSource,
  computeDerived,
  contiguousRun,
  createDerivedPiece,
  deriveCanvas,
  deriveFacing,
  deriveInterfacing,
  deriveLining,
  derivePatchPocket,
  derivePocketBag,
  derivedStatus,
  facingSplit,
  padStitchRows,
  pocketOutline,
  rederive,
  sourceSignature,
} from "./derive";
import { pieceMatrix } from "./transform";
import { applyAll } from "./geometry";

const defaults = { allowance: 10, hemAllowance: 30, chosen: true };
// A 100 × 200 bodice-ish rectangle. Edges: 0 top (neck), 1 right (side),
// 2 bottom (hem), 3 left (centre front).
const rectPts: Pt[] = [
  { x: 0, y: 0 },
  { x: 100, y: 0 },
  { x: 100, y: 200 },
  { x: 0, y: 200 },
];
function shell(scale = 1): Piece {
  const p = createRasterPiece({
    outline: rectPts,
    fileName: "f",
    method: "polygon",
    layoutSignature: "s",
    pieces: [],
  })!;
  const seam = newSeamSpec(rectPts);
  seam.edges[2] = defaultEdgeSpec({ kind: "hem" });
  void scale;
  return {
    ...p,
    seam,
    grainline: [
      { x: 50, y: 150 },
      { x: 50, y: 50 },
    ],
  };
}

describe("facing", () => {
  it("finds contiguous edge runs, wrapping", () => {
    expect(contiguousRun([3, 0], 4)).toEqual([3, 0]);
    expect(contiguousRun([0, 2], 4)).toBeNull();
    expect(contiguousRun([0, 1, 2, 3], 4)).toBeNull();
    expect(contiguousRun([], 4)).toBeNull();
  });

  it("cuts a band along one edge", () => {
    const r = facingSplit(rectPts, [0, 1, 2, 3], [0], 30)!;
    expect(area(r.band)).toBeCloseTo(3000, 6);
    expect(area(r.rest)).toBeCloseTo(17000, 6);
  });

  it("cuts an L-shaped band along two edges (neck + front)", () => {
    const r = facingSplit(rectPts, [0, 1, 2, 3], [3, 0], 20)!;
    // Band: 20 wide along the top (100) and left (200), overlap counted once.
    expect(area(r.band)).toBeCloseTo(100 * 20 + 200 * 20 - 400, 6);
  });

  it("derives a facing piece with inherited edge kinds", () => {
    const g = deriveFacing(shell(), defaults, 1, { edges: [0], width: 30 });
    expect(g.error).toBeUndefined();
    expect(area(g.outline)).toBeCloseTo(3000, 6);
    expect(g.seam?.edges.every((e) => e.kind === "seam")).toBe(true);
  });

  it("follows a curved neckline", () => {
    // Half-disc neckline cut into a square.
    const pts: Pt[] = [{ x: 0, y: 0 }];
    for (let i = 0; i <= 18; i++) {
      const a = Math.PI - (Math.PI * i) / 18;
      pts.push({ x: 50 + 25 * Math.cos(a), y: 25 * Math.sin(a) });
    }
    pts.push({ x: 100, y: 0 }, { x: 100, y: 100 }, { x: 0, y: 100 });
    const corners = [0, 1, 19, 20, 21, 22];
    const r = facingSplit(pts, corners, [1], 10)!;
    expect(r).not.toBeNull();
    // Area of a half annulus between radii 25 and 35, plus small ends.
    const halfRing = (Math.PI * (35 * 35 - 25 * 25)) / 2;
    expect(area(r.band)).toBeGreaterThan(halfRing * 0.9);
    expect(area(r.band)).toBeLessThan(halfRing * 1.2);
  });

  it("stays inside a neckline that runs tangentially into the shoulder", () => {
    // Quarter-circle neck (r 70) tangent to a nearly horizontal shoulder and
    // to the centre front; the band (60) is nearly the radius.
    const pts: Pt[] = [];
    for (let i = 0; i <= 18; i++) {
      const a = Math.PI + (Math.PI / 2) * (i / 18);
      pts.push({ x: 70 + 70 * Math.cos(a), y: 90 + 70 * Math.sin(a) });
    }
    // pts[0] = (0, 90) CF neck point, pts[18] = (70, 20) shoulder neck point.
    pts.push({ x: 200, y: 5 }, { x: 220, y: 300 }, { x: 0, y: 300 });
    const corners = [0, 18, 19, 20, 21];
    const r = facingSplit(pts, corners, [0], 60)!;
    expect(r).not.toBeNull();
    for (const p of r.band) {
      expect(p.x).toBeGreaterThan(-0.5);
      expect(p.y).toBeGreaterThan(4);
      expect(p.y).toBeLessThan(160);
    }
    expect(area(r.band) + area(r.rest)).toBeCloseTo(area(pts), 0);
  });
});

describe("lining", () => {
  it("is shorter at the hem", () => {
    const g = deriveLining(shell(), defaults, 1, {
      hemEdge: 2,
      shorten: 20,
      pleatEdge: -1,
      pleat: 0,
    });
    expect(bounds(g.outline).height).toBeCloseTo(180, 6);
    // The hem edge is still a hem.
    expect(g.seam?.edges.some((e) => e.kind === "hem")).toBe(true);
  });

  it("adds a centre-back pleat", () => {
    const g = deriveLining(shell(), defaults, 1, {
      hemEdge: -1,
      shorten: 0,
      pleatEdge: 3,
      pleat: 25,
    });
    expect(bounds(g.outline).width).toBeCloseTo(125, 6);
    expect(bounds(g.outline).x).toBeCloseTo(-25, 6);
  });

  it("removes the facing area", () => {
    const g = deriveLining(shell(), defaults, 1, {
      hemEdge: 2,
      shorten: 20,
      pleatEdge: -1,
      pleat: 0,
      facingEdges: [0],
      facingWidth: 50,
    });
    const b = bounds(g.outline);
    expect(b.y).toBeCloseTo(50, 6);
    expect(b.height).toBeCloseTo(130, 6);
  });

  it("removes the facing area of a source with included allowance", () => {
    const s = shell();
    s.seam = { ...s.seam!, existing: 10 };
    const g = deriveLining(s, defaults, 1, {
      facingEdges: [0],
      facingWidth: 40,
    });
    const b = bounds(g.outline);
    expect(b.x).toBeCloseTo(10, 6);
    expect(b.y).toBeCloseTo(50, 6);
  });
});

describe("interfacing, canvas", () => {
  it("is identical or net", () => {
    const id = deriveInterfacing(shell(), defaults, 1, { mode: "identical" });
    expect(id.seam?.enabled).toBe(true);
    expect(id.seam?.edges.filter((e) => e.kind === "hem")).toHaveLength(1);
    const net = deriveInterfacing(shell(), defaults, 1, {
      mode: "net",
      trim: 3,
    });
    expect(net.seam).toBeUndefined();
    expect(area(net.outline)).toBeCloseTo(94 * 194, 6);
  });

  it("derives a canvas without allowances and a shorter chest piece", () => {
    const canvas = deriveCanvas(shell(), defaults, 1, { inset: 0, length: 0 });
    expect(canvas.seam).toBeUndefined();
    expect(area(canvas.outline)).toBeCloseTo(20000, 6);
    const chest = deriveCanvas(shell(), defaults, 1, { inset: 5, length: 80 });
    const b = bounds(chest.outline);
    expect(b.y).toBeCloseTo(5, 6);
    expect(b.y + b.height).toBeCloseTo(85, 6);
    expect(b.width).toBeCloseTo(90, 6);
  });
});

describe("pockets", () => {
  it("makes a patch pocket with a folded hem and a placement mark", () => {
    const g = derivePatchPocket(shell(), 1, {
      width: 100,
      height: 120,
      hem: 30,
      allowance: 10,
      radius: 0,
      atX: 50,
      atY: 100,
    });
    expect(g.seam?.edges[0].kind).toBe("hem");
    expect(g.seam?.edges[0].allowance).toBe(30);
    expect(g.sourceMarks?.[0].closed).toBe(true);
    expect(bounds(g.sourceMarks![0].pts)).toEqual({
      x: 0,
      y: 40,
      width: 100,
      height: 120,
    });
  });

  it("rounds the bottom corners", () => {
    const { outline, corners } = pocketOutline(100, 120, 20);
    expect(corners).toEqual([0, 1]);
    expect(area(outline)).toBeCloseTo(12000 - (4 - Math.PI) * 200, -1);
  });

  it("scales the placement mark of a raster parent", () => {
    const g = derivePatchPocket(shell(), 2, {
      width: 100,
      height: 120,
      hem: 30,
      allowance: 10,
      atX: 50,
      atY: 100,
    });
    expect(bounds(g.sourceMarks![0].pts).width).toBeCloseTo(50, 6);
  });

  it("makes an inseam pocket bag along a side seam", () => {
    const g = derivePocketBag(shell(), defaults, 1, {
      edge: 1,
      from: 30,
      opening: 80,
      extend: 10,
      depth: 60,
    });
    expect(g.error).toBeUndefined();
    const b = bounds(g.outline);
    // Straight edge on the side seam (x = 100), bag reaches 60 inward.
    expect(b.x + b.width).toBeCloseTo(100, 6);
    expect(b.x).toBeCloseTo(40, 6);
    expect(b.height).toBeCloseTo(100, 6);
    expect(g.seam?.edges[0].allowance).toBe(10);
    expect(g.sourceMarks).toHaveLength(2);
  });

  it("rejects an opening longer than the seam", () => {
    expect(
      derivePocketBag(shell(), defaults, 1, {
        edge: 1,
        from: 150,
        opening: 80,
        extend: 0,
        depth: 60,
      }).error,
    ).toBe("size");
  });
});

describe("links and staleness (D#11)", () => {
  it("creates a linked piece next to its source, same size on the table", () => {
    const src = shell();
    const geometry = computeDerived("interfacing", src, defaults, 2, {
      mode: "net",
    });
    const d = createDerivedPiece({
      source: src,
      pieces: [src],
      patternScale: 2,
      kind: "interfacing",
      params: { mode: "net" },
      geometry,
      name: "Interfacing",
      material: Material.Interfacing,
      quantity: 2,
      mirrorRule: MirrorRule.Pair,
    });
    expect(d.source.kind).toBe("vector");
    expect(d.derived?.sourceId).toBe(src.id);
    const a = bounds(applyAll(pieceMatrix(src, 2), src.outline));
    const b = bounds(applyAll(pieceMatrix(d, 2), d.outline));
    expect(b.width).toBeCloseTo(a.width, 6);
    expect(b.height).toBeCloseTo(a.height, 6);
    expect(b.y).toBeCloseTo(a.y, 6);
    expect(b.x).toBeGreaterThan(a.x + a.width);
    expect(d.grainline).not.toBeNull();
  });

  it("flags the derived piece when the source changes, and re-derives", () => {
    const src = shell();
    const params = { edges: [0], width: 30 };
    const geometry = computeDerived("facing", src, defaults, 1, params);
    const d = createDerivedPiece({
      source: src,
      pieces: [src],
      patternScale: 1,
      kind: "facing",
      params,
      geometry,
      name: "Facing",
      material: Material.Shell,
      quantity: 1,
      mirrorRule: MirrorRule.Identical,
    });
    expect(derivedStatus(d, [src, d], 1)).toBe("ok");
    const changed = {
      ...src,
      seam: { ...src.seam!, existing: 5 },
    };
    expect(sourceSignature(changed, 1)).not.toBe(sourceSignature(src, 1));
    expect(derivedStatus(d, [changed, d], 1)).toBe("stale");
    expect(derivedStatus(d, [d], 1)).toBe("orphan");
    const r = rederive(d, changed, defaults, 1);
    expect(r.error).toBeUndefined();
    expect(derivedStatus(r.piece, [changed, r.piece], 1)).toBe("ok");
    expect(r.piece.placement).toEqual(d.placement);
    expect(area(r.piece.outline)).toBeCloseTo(90 * 30, 6);
    const ack = acknowledgeSource(d, changed, 1);
    expect(derivedStatus(ack, [changed, ack], 1)).toBe("ok");
    expect(ack.outline).toBe(d.outline);
  });

  it("works from a dimension-only source", () => {
    const s = createShapePiece({
      shape: { type: "rectangle", width: 100, height: 50 },
      at: { x: 0, y: 0 },
      pieces: [],
    });
    const g = computeDerived("canvas", s, defaults, 3, {});
    expect(area(g.outline)).toBeCloseTo(5000, 6);
  });
});

describe("pad-stitching guides", () => {
  it("draws rows parallel to the roll line on the lapel side", () => {
    // Roll line from (0, 150) to (60, 0) on the rectangle: the lapel is
    // the small triangle at the top-left.
    const rows = padStitchRows(
      rectPts,
      [
        { x: 0, y: 150 },
        { x: 60, y: 0 },
      ],
      10,
    );
    expect(rows.length).toBeGreaterThan(3);
    for (const [a, b] of rows) {
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      // Above-left of the roll line: 150·x + 60·y < 9000.
      expect(150 * mid.x + 60 * mid.y).toBeLessThan(9000);
      // Parallel: direction (60, −150).
      const cross = (b.x - a.x) * -150 - (b.y - a.y) * 60;
      expect(Math.abs(cross)).toBeLessThan(1e-6);
    }
  });
});
