import { describe, expect, it } from "@jest/globals";
import { IDENTITY, dist } from "./geometry";
import { createRasterPiece } from "./create";
import { Nap, Piece } from "./model";
import {
  fitFontSize,
  foldDecoration,
  grainDecoration,
  labelPlacement,
} from "./decorations";

function piece(over: Partial<Piece> = {}): Piece {
  const p = createRasterPiece({
    outline: [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 200 },
      { x: 0, y: 200 },
    ],
    fileName: "f",
    method: "polygon",
    layoutSignature: "",
    pieces: [],
  })!;
  return { ...p, ...over };
}

describe("decorations", () => {
  it("extends the grainline across the piece and beyond, with nap arrows", () => {
    const p = piece({
      grainline: [
        { x: 50, y: 120 },
        { x: 50, y: 80 },
      ],
    });
    const g = grainDecoration(p, IDENTITY, 10, 8)!;
    expect(g.line[0]).toEqual({ x: 50, y: 210 });
    expect(g.line[1]).toEqual({ x: 50, y: -10 });
    expect(g.arrows).toHaveLength(2);
    const one = grainDecoration({ ...p, nap: Nap.OneWay }, IDENTITY, 10, 8)!;
    expect(one.arrows).toHaveLength(1);
    expect(one.arrows[0].tip).toEqual({ x: 50, y: -10 });
    expect(
      grainDecoration({ ...p, grainline: null }, IDENTITY, 10, 8),
    ).toBeNull();
  });

  it("puts fold brackets on the inside of the piece", () => {
    const p = piece({
      onFold: true,
      foldLine: [
        { x: 0, y: 0 },
        { x: 0, y: 200 },
      ],
    });
    const f = foldDecoration(p, IDENTITY, 20)!;
    expect(f.brackets).toHaveLength(2);
    expect(f.brackets[0].from.x).toBeCloseTo(20);
    expect(f.brackets[0].to.x).toBeCloseTo(0);
    expect(foldDecoration({ ...p, onFold: false }, IDENTITY, 20)).toBeNull();
  });

  it("places labels with room and fits the font", () => {
    const { point, radius } = labelPlacement(piece(), IDENTITY);
    expect(dist(point, { x: 50, y: 100 })).toBeLessThan(51);
    expect(radius).toBeGreaterThan(45);
    expect(fitFontSize(["FRONT"], 40, 1000)).toBe(40);
    expect(fitFontSize(["A VERY LONG PIECE NAME"], 40, 50)).toBeLessThan(10);
    expect(fitFontSize(["x"], 40, 0)).toBe(12);
  });
});
