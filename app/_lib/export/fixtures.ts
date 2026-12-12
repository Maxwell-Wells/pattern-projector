import {
  Material,
  MirrorRule,
  Piece,
  createRasterPiece,
  createShapePiece,
  newCutRequirement,
} from "../pieces";

export function sampleShapePiece(): Piece {
  const p = createShapePiece({
    shape: { type: "rectangle", width: 200, height: 100 },
    at: { x: 300, y: 200 },
    pieces: [],
    name: "Pocket <A> & co",
    now: 1,
  });
  return {
    ...p,
    number: "3",
    size: "M",
    cuts: [
      newCutRequirement({
        material: Material.Shell,
        quantity: 2,
        mirrorRule: MirrorRule.Pair,
      }),
      newCutRequirement({ material: Material.Interfacing, quantity: 1 }),
    ],
  };
}

export function sampleRasterPiece(): Piece {
  const p = createRasterPiece({
    outline: [
      { x: 100, y: 100 },
      { x: 300, y: 100 },
      { x: 300, y: 250 },
      { x: 100, y: 250 },
    ],
    fileName: "pattern.pdf",
    method: "polygon",
    layoutSignature: "x",
    pieces: [],
    now: 2,
  }) as Piece;
  return {
    ...p,
    name: "Front",
    grainline: [
      { x: 200, y: 120 },
      { x: 200, y: 230 },
    ],
  };
}
