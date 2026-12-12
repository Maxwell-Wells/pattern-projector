import { describe, expect, it } from "@jest/globals";
import { syncInstances } from "./instances";
import { newMaterialLayout } from "./model";
import { autoNest } from "./plan";
import { layoutStatus, unassignedMaterials, validateLayout } from "./validate";
import { CM, ctxFor, fabric, rectPiece } from "./test-helpers";
import { Material } from "@/_lib/pieces/model";

const nameOf = (p: { name: string }) => p.name;

function setup(pieces: ReturnType<typeof rectPiece>[], f = fabric()) {
  const ctx = ctxFor(pieces, f);
  const layout = newMaterialLayout("shell");
  const instances = syncInstances(layout, pieces, f);
  return { ctx, layout: { ...layout, instances } };
}

describe("validateLayout (LAY-13)", () => {
  it("is green for a clean nested layout", () => {
    const pieces = [
      rectPiece(20, 40, { id: "a", name: "Sleeve", quantity: 2, pair: true }),
    ];
    const { ctx, layout } = setup(pieces);
    const out = autoNest(ctx, layout.instances, { mode: "all", trials: 1 });
    const issues = validateLayout(
      ctx,
      { ...layout, instances: out.instances },
      nameOf,
    );
    expect(issues.filter((i) => i.severity !== "info")).toEqual([]);
    expect(layoutStatus(issues)).toBe("green");
  });

  it("reports missing pieces once per piece", () => {
    const pieces = [
      rectPiece(20, 40, { id: "a", name: "Pocket", quantity: 3 }),
    ];
    const { ctx, layout } = setup(pieces);
    const issues = validateLayout(ctx, layout, nameOf);
    const missing = issues.filter((i) => i.code === "notPlaced");
    expect(missing).toHaveLength(1);
    expect(missing[0].params).toMatchObject({
      piece: "Pocket",
      count: 3,
      total: 3,
    });
    expect(layoutStatus(issues)).toBe("red");
  });

  it("flags overlaps and too-small gaps", () => {
    const pieces = [
      rectPiece(20, 20, { id: "a", name: "A" }),
      rectPiece(20, 20, { id: "b", name: "B" }),
    ];
    const { ctx, layout } = setup(pieces);
    const inst = layout.instances;
    const overl = [
      { ...inst[0], placed: true, x: 20 * CM, y: 20 * CM },
      { ...inst[1], placed: true, x: 30 * CM, y: 20 * CM },
    ];
    expect(
      validateLayout(ctx, { ...layout, instances: overl }, nameOf).some(
        (i) => i.code === "overlap",
      ),
    ).toBe(true);
    const close = [
      { ...inst[0], placed: true, x: 20 * CM, y: 20 * CM },
      { ...inst[1], placed: true, x: 40.1 * CM, y: 20 * CM },
    ];
    const issues = validateLayout(ctx, { ...layout, instances: close }, nameOf);
    expect(issues.some((i) => i.code === "tooClose")).toBe(true);
  });

  it("catches two left sleeves on single layer", () => {
    const pieces = [
      rectPiece(20, 40, { id: "a", name: "Sleeve", quantity: 2, pair: true }),
    ];
    const { ctx, layout } = setup(pieces);
    const out = autoNest(ctx, layout.instances, { mode: "all", trials: 1 });
    const bad = out.instances.map((i) => ({ ...i, mirrored: false }));
    const issues = validateLayout(ctx, { ...layout, instances: bad }, nameOf);
    expect(issues.find((i) => i.code === "pair")?.params).toMatchObject({
      left: 2,
      right: 0,
    });
  });

  it("catches half a back on single layer and nap violations", () => {
    const pieces = [rectPiece(20, 40, { id: "b", name: "Back", onFold: true })];
    const f = fabric({ nap: "oneWay" });
    const { ctx, layout } = setup(pieces, f);
    const inst = [
      {
        ...layout.instances[0],
        placed: true,
        x: 30 * CM,
        y: 30 * CM,
        unfold: false,
        flip180: true,
      },
    ];
    const codes = validateLayout(
      ctx,
      { ...layout, instances: inst },
      nameOf,
    ).map((i) => i.code);
    expect(codes).toContain("halfPiece");
    expect(codes).toContain("nap");
  });

  it("lets the user accept an issue knowingly", () => {
    const pieces = [rectPiece(20, 40, { id: "a", name: "Pocket" })];
    const { ctx, layout } = setup(pieces);
    const key = validateLayout(ctx, layout, nameOf)[0].key;
    const issues = validateLayout(ctx, { ...layout, accepted: [key] }, nameOf);
    expect(issues[0].accepted).toBe(true);
    expect(layoutStatus(issues)).toBe("green");
  });

  it("shows shrinkage as information (D#1)", () => {
    const f = fabric({ shrinkLength: 5, compensateShrinkage: true });
    const { ctx, layout } = setup([], f);
    const issues = validateLayout(ctx, layout, nameOf);
    expect(issues).toHaveLength(1);
    expect(issues[0]).toMatchObject({ code: "shrinkage", severity: "info" });
  });

  it("lists materials without a fabric", () => {
    const pieces = [rectPiece(10, 10, { material: Material.Interfacing })];
    expect(unassignedMaterials(pieces, { layouts: {} })).toEqual([
      "interfacing",
    ]);
  });
});
