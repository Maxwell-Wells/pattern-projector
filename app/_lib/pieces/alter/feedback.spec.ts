import { describe, expect, it } from "@jest/globals";
import { area } from "../geometry";
import { Pt } from "../model";
import {
  FeedbackEntry,
  entryToOp,
  feedbackToOps,
  movingSidePoint,
  validateEntry,
} from "./feedback";
import { applyOp } from "./ops";
import { Snapshot } from "./types";
import {
  RECIPES_KEY,
  parseRecipes,
  recipeFromOps,
  serializeRecipes,
  withAmounts,
} from "./recipes";
import { buildWizardOp } from "./wizards";

const P = (x: number, y: number): Pt => ({ x, y });
const snap = (extra: Partial<Snapshot> = {}): Snapshot => ({
  outline: [P(0, 0), P(100, 0), P(100, 200), P(0, 200)],
  holes: [],
  grainline: null,
  foldLine: null,
  marks: [],
  ...extra,
});
const entry = (e: Partial<FeedbackEntry>): FeedbackEntry => ({
  id: "e",
  kind: "edge",
  mode: "pinch",
  at: P(0, 0),
  to: P(0, 200),
  amount: 10,
  ...e,
});

describe("muslin feedback", () => {
  it("pinch along an edge tapering to nothing removes a thin wedge", () => {
    const o = entryToOp(snap(), entry({}));
    if (!o.ok) throw 1;
    const r = applyOp(snap(), o.op);
    if (!r.ok) throw 1;
    expect(area(r.snap.outline)).toBeCloseTo(20000 - 1000, 0);
  });
  it("add at the side seam grows it", () => {
    const o = entryToOp(
      snap(),
      entry({ mode: "add", at: P(100, 100), to: P(100, 200) }),
    );
    if (!o.ok) throw 1;
    const r = applyOp(snap(), o.op);
    if (!r.ok) throw 1;
    expect(area(r.snap.outline)).toBeGreaterThan(20000);
  });
  it("a local bump fades out both ways", () => {
    const o = entryToOp(
      snap(),
      entry({ kind: "local", mode: "add", at: P(100, 100), length: 40 }),
    );
    if (!o.ok) throw 1;
    const r = applyOp(snap(), o.op);
    if (!r.ok) throw 1;
    expect(area(r.snap.outline)).toBeGreaterThan(20000);
    expect(r.snap.outline.some((p) => p.x > 109.9 && p.x < 110.1)).toBe(true);
  });
  it("a wedge pinch to an interior hinge takes out a wedge and keeps the grain", () => {
    const s = snap({ grainline: [P(20, 20), P(20, 100)] });
    const o = entryToOp(
      s,
      entry({ kind: "wedge", at: P(100, 100), to: P(20, 100), amount: 8 }),
    );
    if (!o.ok) throw 1;
    const r = applyOp(s, o.op);
    if (!r.ok) throw 1;
    expect(area(r.snap.outline)).toBeLessThan(20000);
    expect(r.snap.grainline).toEqual(s.grainline);
  });
  it("a wedge add registers an open gap mark", () => {
    const o = entryToOp(
      snap(),
      entry({ kind: "wedge", mode: "add", at: P(100, 100), to: P(20, 100) }),
    );
    if (!o.ok) throw 1;
    const r = applyOp(snap(), o.op);
    if (!r.ok) throw 1;
    expect(r.snap.marks.some((m) => m.kind === "gap")).toBe(true);
  });
  it("moving side is the side without the grainline", () => {
    const s = snap({ grainline: [P(50, 10), P(50, 60)] });
    const side = movingSidePoint(s, P(100, 100), P(20, 100));
    if (!side.ok) throw 1;
    expect(side.side.y).toBeGreaterThan(100);
  });
  it("validates entries", () => {
    expect(validateEntry(entry({ amount: 0 }))).toBe(false);
    expect(validateEntry(entry({ to: P(0, 0) }))).toBe(false);
    expect(validateEntry(entry({ kind: "local", length: 0 }))).toBe(false);
    expect(entryToOp(snap(), entry({ amount: -2 })).ok).toBe(false);
  });
  it("applies several entries in order against the changing geometry", () => {
    const r = feedbackToOps(snap(), [
      entry({ id: "1" }),
      entry({
        id: "2",
        mode: "add",
        at: P(100, 100),
        to: P(100, 200),
        amount: 5,
      }),
    ]);
    if (!r.ok) throw 1;
    expect(r.ops).toHaveLength(2);
    expect(area(r.final.outline)).toBeGreaterThan(20000 - 1000);
  });
  it("reports which entry failed", () => {
    const r = feedbackToOps(snap(), [entry({}), entry({ amount: 0 })]);
    expect(r.ok).toBe(false);
    if (!r.ok) expect((r as any).index).toBe(1);
  });
});

describe("recipes", () => {
  const tagged = (id: string, amount: number) => {
    const r = buildWizardOp(id, {
      picks: [P(0, 100), P(100, 100), P(50, 150)],
      amount,
      opts: { trueDist: 10 },
      grain: null,
    });
    if (!r.ok) throw 1;
    return r.op;
  };
  it("collects tagged steps with amounts and options", () => {
    const r = recipeFromOps(
      "Mine",
      [tagged("lengthen", 28), tagged("broadBack", 7)],
      5,
    );
    expect(r?.steps.map((s) => [s.wizard, s.amount])).toEqual([
      ["lengthen", 28],
      ["broadBack", 7],
    ]);
    expect(r?.steps[0].opts.trueDist).toBe(10);
    expect(r?.createdAt).toBe(5);
  });
  it("ignores untagged ops and returns null when nothing is left", () => {
    expect(
      recipeFromOps("x", [
        { id: "1", label: "", type: "removeMark", markId: "m" },
      ]),
    ).toBeNull();
  });
  it("round-trips through storage and drops bad data", () => {
    const r = recipeFromOps("Mine", [tagged("lengthen", 28)])!;
    expect(parseRecipes(serializeRecipes([r]))).toEqual([r]);
    expect(parseRecipes("{nope")).toEqual([]);
    expect(parseRecipes(null)).toEqual([]);
    expect(
      parseRecipes(
        JSON.stringify({
          recipes: [
            { id: 1 },
            { id: "a", steps: [{ wizard: "x", amount: "no" }] },
          ],
        }),
      ),
    ).toEqual([]);
    expect(RECIPES_KEY).toBe("alterationRecipes");
  });
  it("rebuilds an op from a step for guided placement", () => {
    const r = recipeFromOps("Mine", [tagged("lengthen", 28)])!;
    const step = withAmounts(r, [14]).steps[0];
    const op = buildWizardOp(step.wizard, {
      picks: [P(0, 100), P(100, 100), P(50, 150)],
      amount: step.amount,
      opts: step.opts,
      grain: null,
    });
    if (!op.ok) throw 1;
    const res = applyOp(snap(), op.op);
    if (!res.ok) throw 1;
    expect(area(res.snap.outline)).toBeCloseTo(100 * 214);
  });
  it("keeps the old amount for a non-finite edit", () => {
    const r = recipeFromOps("Mine", [tagged("lengthen", 28)])!;
    expect(withAmounts(r, [NaN]).steps[0].amount).toBe(28);
  });
});
