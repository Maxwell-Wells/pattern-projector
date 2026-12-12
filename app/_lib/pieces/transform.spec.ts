import { describe, expect, it } from "@jest/globals";
import {
  IDENTITY,
  apply,
  compose,
  rotation,
  scaling,
  translation,
} from "./geometry";
import { createRasterPiece, createShapePiece } from "./create";
import { Nap, Piece } from "./model";
import {
  PT_TO_PX,
  affineFromMatrix,
  alignGrainPlacement,
  flipPlacement,
  focusTransform,
  grainAngleOnTable,
  grainDeviation,
  layoutLineToPiece,
  matrixFromAffine,
  nudgePlacement,
  pieceMatrix,
  rotatePlacement,
} from "./transform";

function close(
  a: { x: number; y: number },
  b: { x: number; y: number },
  eps = 1e-6,
) {
  expect(Math.abs(a.x - b.x)).toBeLessThan(eps);
  expect(Math.abs(a.y - b.y)).toBeLessThan(eps);
}

function rasterPiece(): Piece {
  const p = createRasterPiece({
    outline: [
      { x: 100, y: 100 },
      { x: 200, y: 100 },
      { x: 200, y: 300 },
      { x: 100, y: 300 },
    ],
    fileName: "f.pdf",
    method: "polygon",
    layoutSignature: "",
    pieces: [],
  })!;
  return {
    ...p,
    grainline: [
      { x: 150, y: 250 },
      { x: 150, y: 150 },
    ],
  };
}

describe("pieceMatrix", () => {
  it("leaves a new raster piece exactly where it was on the page", () => {
    const p = rasterPiece();
    const m = pieceMatrix(p, 1);
    close(apply(m, { x: 100, y: 100 }), {
      x: 100 * PT_TO_PX,
      y: 100 * PT_TO_PX,
    });
    const m2 = pieceMatrix(p, 2);
    close(apply(m2, { x: 100, y: 100 }), {
      x: 200 * PT_TO_PX,
      y: 200 * PT_TO_PX,
    });
  });

  it("keeps dimension-only pieces at true size regardless of pattern scale", () => {
    const p = createShapePiece({
      shape: { type: "rectangle", width: 72, height: 144 },
      at: { x: 0, y: 0 },
      pieces: [],
    });
    const m = pieceMatrix(p, 1.5);
    const a = apply(m, { x: -36, y: 0 });
    const b = apply(m, { x: 36, y: 0 });
    expect(b.x - a.x).toBeCloseTo(96); // one inch in CSS px
  });

  it("round-trips ml-matrix", () => {
    const a = compose(translation(3, 4), rotation(20));
    expect(affineFromMatrix(matrixFromAffine(a))).toEqual(
      a.map((v) => expect.closeTo(v, 9)),
    );
  });
});

describe("placement operations", () => {
  it("rotates clockwise on the table about the anchor", () => {
    const p = rasterPiece();
    const r = rotatePlacement(p, 90, IDENTITY, false);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.placement.rotation).toBeCloseTo(90);
    expect(r.placement.x).toBe(p.placement.x);
  });

  it("restricts rotation to 180° with grain lock and refuses for one-way nap", () => {
    const p = rasterPiece();
    const r = rotatePlacement(p, 15, IDENTITY, true);
    expect(r.ok && r.placement.rotation).toBeCloseTo(180);
    expect(
      rotatePlacement({ ...p, nap: Nap.OneWay }, 15, IDENTITY, true),
    ).toEqual({ ok: false, reason: "nap" });
  });

  it("rotates in table direction even when the whole page is mirrored", () => {
    const p = rasterPiece();
    const global = scaling(-1, 1);
    const r = rotatePlacement(p, 90, global, false);
    if (!r.ok) throw new Error();
    const before = grainAngleOnTable(p, global, 1)!;
    const after = grainAngleOnTable(
      { ...p, placement: r.placement },
      global,
      1,
    )!;
    expect((after - before + 360) % 360).toBeCloseTo(90);
  });

  it("flips horizontally on the table", () => {
    const p = {
      ...rasterPiece(),
      placement: { ...rasterPiece().placement, rotation: 30 },
    };
    const f = flipPlacement(p.placement, "horizontal", IDENTITY);
    expect(f.mirrored).toBe(true);
    // The grain (pointing up-ish, rotated 30° cw) mirrors left/right.
    const a = grainAngleOnTable(p, IDENTITY, 1)!;
    const b = grainAngleOnTable({ ...p, placement: f }, IDENTITY, 1)!;
    expect((a + b) % 360).toBeCloseTo(180);
  });

  it("nudges in table directions", () => {
    const p = rasterPiece();
    const global = rotation(90);
    const n = nudgePlacement(p.placement, { x: 96, y: 0 }, global, 1);
    // A page rotated 90° clockwise: table +x is layout −y.
    expect(n.x).toBeCloseTo(p.placement.x);
    expect(n.y - p.placement.y).toBeCloseTo(-72);
  });

  it("measures and fixes grain deviation", () => {
    const p = rasterPiece(); // grain points up: 270°
    expect(grainAngleOnTable(p, IDENTITY, 1)).toBeCloseTo(270);
    expect(grainDeviation(p, IDENTITY, 1, 0)).toBeCloseTo(90);
    expect(grainDeviation(p, IDENTITY, 1, 90)).toBeCloseTo(0);
    const aligned = alignGrainPlacement(p, IDENTITY, 1, 0)!;
    expect(
      grainDeviation({ ...p, placement: aligned }, IDENTITY, 1, 0),
    ).toBeCloseTo(0);
    expect(grainDeviation({ ...p, grainline: null }, IDENTITY, 1)).toBeNull();
  });

  it("brings the piece to the centre with its grain on the axis", () => {
    const p = rasterPiece();
    const center = { x: 1000, y: 500 };
    const g = focusTransform(p, translation(13, 7), 1, center, 0);
    const m = compose(g, pieceMatrix(p, 1));
    close(apply(m, { x: 150, y: 200 }), center, 1e-6);
    expect(grainDeviation(p, g, 1, 0)).toBeCloseTo(0);
  });

  it("converts a line-tool line into piece coordinates", () => {
    const p = {
      ...rasterPiece(),
      placement: { ...rasterPiece().placement, rotation: 90 },
    };
    const m = pieceMatrix(p, 1);
    const line: [{ x: number; y: number }, { x: number; y: number }] = [
      apply(m, { x: 120, y: 120 }),
      apply(m, { x: 180, y: 120 }),
    ];
    const local = layoutLineToPiece(line, p, 1);
    close(local[0], { x: 120, y: 120 });
    close(local[1], { x: 180, y: 120 });
  });
});
