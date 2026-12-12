import { describe, expect, it } from "@jest/globals";
import { clearance } from "./collision";
import { syncInstances } from "./instances";
import { newMaterialLayout, defaultLayoutSettings } from "./model";
import { autoNest, geometryOf, layoutStats, planContext } from "./plan";
import { CM, ctxFor, fabric, rectPiece } from "./test-helpers";

function nestAll(
  pieces: ReturnType<typeof rectPiece>[],
  f: ReturnType<typeof fabric>,
) {
  const ctx = ctxFor(pieces, f);
  const inst = syncInstances(newMaterialLayout("shell"), pieces, f);
  const out = autoNest(ctx, inst, { mode: "all", trials: 4 });
  return { ctx, ...out };
}

describe("auto-nesting (LAY-04)", () => {
  it("places everything without overlaps and with the blade gap", () => {
    const pieces = [
      rectPiece(40, 60, { id: "a", quantity: 2, pair: true }),
      rectPiece(30, 50, { id: "b", quantity: 2 }),
      rectPiece(60, 20, { id: "c" }),
      rectPiece(10, 10, { id: "d", quantity: 4 }),
    ];
    const { ctx, instances, result } = nestAll(pieces, fabric());
    expect(result.unplaced).toEqual([]);
    const geoms = instances.map((i) => geometryOf(ctx, i)!);
    for (let i = 0; i < geoms.length; i++) {
      for (let j = i + 1; j < geoms.length; j++) {
        expect(
          clearance(geoms[i].shape, geoms[j].shape, ctx.settings.gap),
        ).toBe("ok");
      }
      expect(geoms[i].shape.box.y).toBeGreaterThanOrEqual(-0.01);
      expect(
        geoms[i].shape.box.y + geoms[i].shape.box.height,
      ).toBeLessThanOrEqual(150 * CM + 0.01);
    }
    const stats = layoutStats(ctx, instances);
    expect(stats.efficiency).toBeGreaterThan(0.3);
    // Lower bound: total area / width.
    expect(stats.usedLength).toBeGreaterThanOrEqual(
      stats.pieceArea / (150 * CM),
    );
  });

  it("keeps grain: never rotates 90° to save fabric (D#13)", () => {
    // A 140 cm long piece across a 150 cm fabric would fit crosswise only.
    const pieces = [rectPiece(30, 140, { id: "long" })];
    const { ctx, instances } = nestAll(pieces, fabric());
    const g = geometryOf(ctx, instances[0])!;
    expect(g.shape.box.width).toBeCloseTo(140 * CM);
  });

  it("respects nap: no 180° rotation on napped fabric", () => {
    const pieces = [rectPiece(30, 50, { id: "a", quantity: 6 })];
    const { instances } = nestAll(pieces, fabric({ nap: "oneWay" }));
    expect(instances.every((i) => !i.flip180)).toBe(true);
  });

  it("avoids flaws (FAB-02)", () => {
    const flaw = {
      id: "x",
      x: 10 * CM,
      y: 10 * CM,
      radius: 2 * CM,
      severity: "avoid" as const,
      note: "",
    };
    const f = fabric({ flaws: [flaw] });
    const pieces = [rectPiece(20, 20, { id: "a" })];
    const { ctx, instances } = nestAll(pieces, f);
    const g = geometryOf(ctx, instances[0])!;
    const b = g.shape.box;
    const inside =
      flaw.x > b.x - flaw.radius &&
      flaw.x < b.x + b.width + flaw.radius &&
      flaw.y > b.y - flaw.radius &&
      flaw.y < b.y + b.height + flaw.radius;
    expect(inside).toBe(false);
  });

  it("puts fold pieces on the fold of folded fabric", () => {
    const pieces = [
      rectPiece(25, 60, { id: "back", onFold: true }),
      rectPiece(20, 40, { id: "x", quantity: 2, pair: true }),
    ];
    const { ctx, instances } = nestAll(pieces, fabric({ fold: "lengthwise" }));
    const back = instances.find((i) => i.pieceId === "back")!;
    const g = geometryOf(ctx, back)!;
    expect(g.shape.box.y).toBeCloseTo(0, 1);
    expect(g.fold![0].y).toBeCloseTo(0, 1);
  });

  it("reports pieces that do not fit a limited length (PRJ-03)", () => {
    const pieces = [rectPiece(40, 60, { id: "a", quantity: 4 })];
    const f = fabric({ width: 50 * CM, length: 130 * CM });
    const { result } = nestAll(pieces, f);
    expect(result.unplaced.length).toBe(2);
  });

  it("keeps locked pieces where they are", () => {
    const pieces = [
      rectPiece(20, 20, { id: "a" }),
      rectPiece(20, 20, { id: "b" }),
    ];
    const f = fabric();
    const ctx = planContext(pieces, {}, f, 1, defaultLayoutSettings());
    const inst = syncInstances(newMaterialLayout("shell"), pieces, f);
    inst[0] = {
      ...inst[0],
      placed: true,
      locked: true,
      x: 100 * CM,
      y: 50 * CM,
    };
    const out = autoNest(ctx, inst, { mode: "all", trials: 2 });
    expect(out.instances[0]).toMatchObject({ x: 100 * CM, y: 50 * CM });
    expect(out.instances[1].placed).toBe(true);
  });

  it("matches plaid phase (LAY-05)", () => {
    const f = fabric({ repeatV: 10 * CM, repeatH: 10 * CM });
    const a = rectPiece(20, 30, { id: "a", quantity: 2 });
    const options = {
      a: {
        grain: "lengthwise" as const,
        allowNapFlip: false,
        hidden: false,
        alignToBorder: false,
        matchPoints: [
          { id: "m", x: 3 * CM, y: 0, label: "side", axis: "length" as const },
        ],
      },
    };
    const ctx = planContext([a], options, f, 1, defaultLayoutSettings());
    const inst = syncInstances(newMaterialLayout("shell"), [a], f);
    const out = autoNest(ctx, inst, { mode: "all", trials: 2 });
    expect(out.result.unplaced).toEqual([]);
    const xs = out.instances.map((i) => {
      const g = geometryOf(ctx, i)!;
      const m = g.matrices[0];
      return m[0] * 3 * CM + m[4];
    });
    const phase = (x: number) => ((x % (10 * CM)) + 10 * CM) % (10 * CM);
    const d = Math.abs(phase(xs[0]) - phase(xs[1]));
    expect(Math.min(d, 10 * CM - d)).toBeLessThan(0.5);
  });
});

import { snapToMatch } from "./plan";
describe("snapToMatch", () => {
  it("moves a dropped piece onto the matching phase", () => {
    const f = fabric({ repeatV: 10 * CM });
    const a = rectPiece(20, 30, { id: "a", quantity: 2 });
    const options = {
      a: {
        grain: "lengthwise" as const,
        allowNapFlip: false,
        hidden: false,
        alignToBorder: false,
        matchPoints: [
          { id: "m", x: 0, y: 0, label: "cf", axis: "length" as const },
        ],
      },
    };
    const ctx = planContext([a], options, f, 1, defaultLayoutSettings());
    const inst = syncInstances(newMaterialLayout("shell"), [a], f).map(
      (i, k) => ({
        ...i,
        placed: true,
        x: k === 0 ? 20 * CM : 53 * CM,
        y: 20 * CM,
      }),
    );
    const out = snapToMatch(ctx, inst, inst[1].id);
    expect(out[1].x).toBeCloseTo(50 * CM);
  });
});
