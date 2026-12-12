import { describe, expect, it } from "@jest/globals";
import { Nap } from "@/_lib/pieces/model";
import {
  instanceGeometry,
  instanceRotation,
  napLocked,
  requiredInstances,
  snapToBorder,
  snapToFold,
  syncInstances,
  isOnFold,
} from "./instances";
import {
  defaultPieceLayoutOptions,
  defaultProduction,
  newMaterialLayout,
  shrinkFactors,
} from "./model";
import { CM, fabric, rectPiece } from "./test-helpers";

const opts = defaultPieceLayoutOptions();

describe("requiredInstances (LAY-02)", () => {
  it("single layer: pair copies alternate mirrored", () => {
    const p = rectPiece(20, 50, { id: "s", quantity: 2, pair: true });
    const r = requiredInstances([p], "shell", fabric(), defaultProduction());
    expect(r.map((x) => x.mirrored)).toEqual([false, true]);
  });
  it("folded: one instance gives a pair", () => {
    const p = rectPiece(20, 50, { id: "s", quantity: 2, pair: true });
    const r = requiredInstances(
      [p],
      "shell",
      fabric({ fold: "lengthwise" }),
      defaultProduction(),
    );
    expect(r).toHaveLength(1);
    expect(r[0].mirrored).toBe(false);
  });
  it("fold pieces: on the fold when folded, unfolded on single layer", () => {
    const p = rectPiece(20, 50, { id: "b", quantity: 1, onFold: true });
    expect(
      requiredInstances(
        [p],
        "shell",
        fabric({ fold: "lengthwise" }),
        defaultProduction(),
      )[0].unfold,
    ).toBe(false);
    expect(
      requiredInstances([p], "shell", fabric(), defaultProduction())[0].unfold,
    ).toBe(true);
  });
  it("production: sizes and plies (LAY-11)", () => {
    const s = rectPiece(20, 50, { id: "s", quantity: 2, size: "S" });
    const m = rectPiece(22, 52, { id: "m", quantity: 2, size: "M" });
    const prod = { enabled: true, plies: 2, sizes: { S: 2, M: 3 } };
    const r = requiredInstances([s, m], "shell", fabric(), prod);
    // S: 4 pieces / 2 plies = 2; M: 6 / 2 = 3
    expect(r.filter((x) => x.pieceId === "s")).toHaveLength(2);
    expect(r.filter((x) => x.pieceId === "m")).toHaveLength(3);
  });
  it("ignores other materials", () => {
    const p = rectPiece(20, 50, { id: "s" });
    expect(
      requiredInstances([p], "lining", fabric(), defaultProduction()),
    ).toHaveLength(0);
  });
});

describe("syncInstances", () => {
  it("keeps placed instances and adds new ones unplaced", () => {
    const p = rectPiece(20, 50, { id: "s", quantity: 1 });
    const layout = newMaterialLayout("shell");
    const first = syncInstances(layout, [p], fabric());
    expect(first).toHaveLength(1);
    expect(first[0].placed).toBe(false);
    const moved = [{ ...first[0], placed: true, x: 100, y: 50 }];
    const p2 = {
      ...p,
      cuts: [{ ...p.cuts[0], quantity: 2, cutAt: [null, null] }],
    };
    const second = syncInstances(
      { ...layout, instances: moved },
      [p2],
      fabric(),
    );
    expect(second).toHaveLength(2);
    expect(second[0]).toMatchObject({ placed: true, x: 100, y: 50 });
    expect(second[1].placed).toBe(false);
  });
});

describe("orientation (LAY-01, LAY-03)", () => {
  it("puts the grain along the fabric length", () => {
    const p = rectPiece(20, 50);
    const inst = { flip180: false, mirrored: false, extraRotation: 0 };
    expect(instanceRotation(p, inst, opts, fabric())).toBeCloseTo(90);
    expect(
      instanceRotation(p, inst, { ...opts, grain: "crosswise" }, fabric()),
    ).toBeCloseTo(180);
    expect(
      instanceRotation(p, inst, { ...opts, grain: "bias" }, fabric()),
    ).toBeCloseTo(135);
  });
  it("geometry: 50 cm along x, 20 cm across", () => {
    const p = rectPiece(20, 50);
    const inst = syncInstances(newMaterialLayout("shell"), [p], fabric())[0];
    const g = instanceGeometry(p, { ...inst, x: 0, y: 0 }, opts, fabric(), 1);
    expect(g.shape.box.width).toBeCloseTo(50 * CM);
    expect(g.shape.box.height).toBeCloseTo(20 * CM);
  });
  it("locks 180° on napped fabric unless overridden (D#13)", () => {
    const p = rectPiece(20, 50);
    expect(napLocked(p, fabric(), opts)).toBe(false);
    expect(napLocked(p, fabric({ nap: "oneWay" }), opts)).toBe(true);
    expect(napLocked({ ...p, nap: Nap.OneWay }, fabric(), opts)).toBe(true);
    expect(
      napLocked(p, fabric({ nap: "oneWay" }), { ...opts, allowNapFlip: true }),
    ).toBe(false);
  });
  it("compensates shrinkage per direction (FAB-05)", () => {
    const f = fabric({
      shrinkLength: 10,
      shrinkWidth: 0,
      compensateShrinkage: true,
    });
    expect(shrinkFactors(f).length).toBeCloseTo(1 / 0.9);
    expect(shrinkFactors({ ...f, compensateShrinkage: false }).length).toBe(1);
    const p = rectPiece(20, 50);
    const inst = syncInstances(newMaterialLayout("shell"), [p], f)[0];
    const g = instanceGeometry(p, inst, opts, f, 1);
    expect(g.shape.box.width).toBeCloseTo((50 * CM) / 0.9);
    expect(g.shape.box.height).toBeCloseTo(20 * CM);
  });
  it("unfolds a fold piece into two halves", () => {
    const p = rectPiece(20, 50, { onFold: true });
    const inst = syncInstances(newMaterialLayout("shell"), [p], fabric())[0];
    const g = instanceGeometry(p, inst, opts, fabric(), 1);
    expect(g.matrices).toHaveLength(2);
    expect(g.shape.box.height).toBeCloseTo(40 * CM);
  });
  it("snaps fold pieces to the fold", () => {
    const f = fabric({ fold: "lengthwise" });
    const p = rectPiece(20, 50, { onFold: true });
    const inst = {
      ...syncInstances(newMaterialLayout("shell"), [p], f)[0],
      x: 30 * CM,
      y: 40 * CM,
    };
    const s = snapToFold(p, inst, opts, f, 1);
    expect(s).not.toBeNull();
    const g = instanceGeometry(p, s!, opts, f, 1);
    expect(isOnFold(g)).toBe(true);
    expect(g.shape.box.y).toBeCloseTo(0);
  });
  it("snaps to a border print (LAY-07)", () => {
    const f = fabric({ border: { edge: "far", inset: 5 * CM } });
    const p = rectPiece(20, 50);
    const inst = {
      ...syncInstances(newMaterialLayout("shell"), [p], f)[0],
      x: 30 * CM,
      y: 40 * CM,
    };
    const g = instanceGeometry(p, inst, opts, f, 1);
    const s = snapToBorder(g, inst, f)!;
    const g2 = instanceGeometry(p, s, opts, f, 1);
    expect(g2.shape.box.y + g2.shape.box.height).toBeCloseTo(145 * CM);
  });
});
