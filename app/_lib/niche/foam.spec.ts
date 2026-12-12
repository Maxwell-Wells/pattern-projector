import { describe, expect, it } from "@jest/globals";
import { createShapePiece } from "../pieces/create";
import {
  baseName,
  bevelLabel,
  bevelSetback,
  edgeLabelPose,
  mirroredPair,
  setAllBevels,
  setBevel,
  sideName,
} from "./foam";

describe("bevels", () => {
  it("labels with a direction arrow", () => {
    expect(bevelLabel({ deg: 45, dir: "out" })).toBe("45° ↗");
    expect(bevelLabel({ deg: 22.5, dir: "in" })).toBe("22.5° ↖");
  });
  it("setback through the material", () => {
    expect(bevelSetback(10, 45)).toBeCloseTo(10, 9);
    expect(bevelSetback(6, 0)).toBe(0);
  });
  it("setBevel replaces per edge and removes at 0", () => {
    let b = setBevel([], { edge: 2, deg: 45, dir: "out" });
    b = setBevel(b, { edge: 0, deg: 30, dir: "in" });
    b = setBevel(b, { edge: 2, deg: 50, dir: "out" });
    expect(b.map((x) => [x.edge, x.deg])).toEqual([
      [0, 30],
      [2, 50],
    ]);
    expect(setBevel(b, { edge: 0, deg: 0, dir: "in" })).toHaveLength(1);
    expect(setAllBevels(4, 45, "out")).toHaveLength(4);
    expect(setAllBevels(4, 0, "out")).toEqual([]);
  });
});

describe("edgeLabelPose", () => {
  it("keeps text upright and offsets to the inside", () => {
    const p = edgeLabelPose({ x: 0, y: 0 }, { x: 10, y: 0 }, 2, true);
    expect(p.angle).toBe(0);
    expect(p.point).toEqual({ x: 5, y: 2 });
    const q = edgeLabelPose({ x: 10, y: 0 }, { x: 0, y: 0 }, 2, true);
    expect(q.angle).toBe(0);
    // travelling the other way flips the normal
    expect(q.point.y).toBe(-2);
    const v = edgeLabelPose({ x: 0, y: 0 }, { x: 0, y: 10 }, 1, false);
    expect(v.angle).toBe(90);
  });
});

describe("mirrored pairs", () => {
  const base = createShapePiece({
    shape: { type: "rectangle", width: 100, height: 60 },
    at: { x: 200, y: 200 },
    pieces: [],
    name: "Pauldron",
  });
  it("tags L/R, mirrors the copy and offsets it", () => {
    const { original, copy } = mirroredPair(base, [base], 20);
    expect(original.name).toBe("Pauldron L");
    expect(copy.name).toBe("Pauldron R");
    expect(original.niche?.side).toBe("L");
    expect(copy.niche?.side).toBe("R");
    expect(copy.niche?.pairId).toBe(original.niche?.pairId);
    expect(copy.placement.mirrored).toBe(true);
    expect(copy.placement.x).toBe(200 + 100 + 20);
    expect(copy.id).not.toBe(original.id);
    expect(copy.number).toBe("2");
  });
  it("an R piece produces an L copy and names don't stack", () => {
    const { original } = mirroredPair(base, [base], 0);
    const r = {
      ...original,
      name: "Pauldron R",
      niche: { ...original.niche, side: "R" as const },
    };
    const again = mirroredPair(r, [r], 0);
    expect(again.copy.name).toBe("Pauldron L");
    expect(again.original.name).toBe("Pauldron R");
  });
  it("name helpers", () => {
    expect(baseName("Bracer L")).toBe("Bracer");
    expect(sideName("", "R")).toBe("R");
  });
});
