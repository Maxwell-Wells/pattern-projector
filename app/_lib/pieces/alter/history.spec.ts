import { describe, expect, it } from "@jest/globals";
import { area } from "../geometry";
import { Piece, Pt } from "../model";
import { createRasterPiece } from "../create";
import {
  acceptAsOriginal,
  appliedTaggedOps,
  canRedo,
  canUndo,
  commitOp,
  isGeometryAltered,
  originalOutline,
  redo,
  revertToOriginal,
  setLinks,
  undo,
} from "./history";
import { buildWizardOp, autoSidePoint, WIZARDS } from "./wizards";
import { applyOp } from "./ops";
import { snapshotOf } from "./history";

const P = (x: number, y: number): Pt => ({ x, y });

function piece(): Piece {
  const p = createRasterPiece({
    outline: [P(0, 0), P(100, 0), P(100, 200), P(0, 200)],
    fileName: "f.pdf",
    method: "polygon",
    layoutSignature: "s",
    pieces: [],
  }) as Piece;
  return { ...p, grainline: [P(50, 20), P(50, 80)] };
}

function lengthenOp(amount: number) {
  const r = buildWizardOp("lengthen", {
    picks: [P(0, 100), P(100, 100), P(50, 180)],
    amount,
    opts: { trueDist: 0 },
    grain: null,
  });
  if (!r.ok) throw new Error(r.error);
  return r.op;
}

describe("history", () => {
  it("records, undoes and redoes without losing the original", () => {
    const p0 = piece();
    const r = commitOp(p0, lengthenOp(20));
    if (!r.ok) throw new Error(r.error);
    const p1 = r.piece;
    expect(area(p1.outline)).toBeCloseTo(100 * 220);
    expect(isGeometryAltered(p1)).toBe(true);
    expect(originalOutline(p1)).toEqual(p0.outline);
    const p2 = undo(p1);
    expect(p2.outline).toEqual(p0.outline);
    expect(canRedo(p2)).toBe(true);
    expect(canUndo(p2)).toBe(false);
    const p3 = redo(p2);
    expect(area(p3.outline)).toBeCloseTo(100 * 220);
  });
  it("drops the redo tail when a new op is committed", () => {
    const r1 = commitOp(piece(), lengthenOp(20));
    if (!r1.ok) throw 1;
    const u = undo(r1.piece);
    const r2 = commitOp(u, lengthenOp(5));
    if (!r2.ok) throw 1;
    expect(r2.piece.alteration!.ops).toHaveLength(1);
    expect(area(r2.piece.outline)).toBeCloseTo(100 * 205);
  });
  it("revert goes to the original, keeping the ops", () => {
    const r1 = commitOp(piece(), lengthenOp(20));
    if (!r1.ok) throw 1;
    const rv = revertToOriginal(r1.piece);
    expect(rv.outline).toEqual(piece().outline);
    expect(rv.alteration!.ops).toHaveLength(1);
    expect(isGeometryAltered(rv)).toBe(false);
  });
  it("accepting as original forgets the history", () => {
    const r1 = commitOp(piece(), lengthenOp(20));
    if (!r1.ok) throw 1;
    const a = acceptAsOriginal(r1.piece);
    expect(a.alteration).toBeUndefined();
    expect(area(a.outline)).toBeCloseTo(100 * 220);
  });
  it("keeps the grainline unmoved", () => {
    const r1 = commitOp(piece(), lengthenOp(20));
    if (!r1.ok) throw 1;
    expect(r1.piece.grainline).toEqual(piece().grainline);
  });
  it("failed ops leave the piece untouched", () => {
    const bad = lengthenOp(5);
    const r = commitOp(piece(), { ...bad, side: P(30, 100) } as any);
    expect(r.ok).toBe(false);
  });
  it("tracks tagged ops and links", () => {
    const r1 = commitOp(piece(), lengthenOp(20));
    if (!r1.ok) throw 1;
    expect(appliedTaggedOps(r1.piece)).toHaveLength(1);
    expect(appliedTaggedOps(undo(r1.piece))).toHaveLength(0);
    expect(setLinks(r1.piece, ["x"]).alteration!.links).toEqual(["x"]);
  });
});

describe("wizards", () => {
  const rect = [P(0, 0), P(100, 0), P(100, 200), P(0, 200)];
  const snap = (grain: [Pt, Pt] | null = null) => ({
    outline: rect,
    holes: [],
    grainline: grain,
    foldLine: null,
    marks: [],
  });
  const run = (
    id: string,
    picks: Pt[],
    amount: number,
    grain = null as any,
  ) => {
    const r = buildWizardOp(id, { picks, amount, opts: {}, grain });
    if (!r.ok) throw new Error(r.error);
    return applyOp(snap(), r.op);
  };
  it("every wizard asks for picks and an amount", () => {
    for (const w of WIZARDS) {
      expect(
        buildWizardOp(w.id, { picks: [], amount: 1, opts: {}, grain: null }).ok,
      ).toBe(false);
      expect(w.steps.length).toBeGreaterThanOrEqual(2);
    }
  });
  it("rejects zero and unknown", () => {
    expect(
      buildWizardOp("nope", { picks: [], amount: 1, opts: {}, grain: null }).ok,
    ).toBe(false);
    expect(
      buildWizardOp("lengthen", {
        picks: [P(0, 1), P(1, 1), P(0, 5)],
        amount: 0,
        opts: {},
        grain: null,
      }).ok,
    ).toBe(false);
  });
  it("FBA opens a dart wedge at the apex and keeps the hinge", () => {
    const r = run("fba", [P(30, 200), P(30, 0), P(80, 100), P(30, 100)], 10);
    expect(r.ok).toBe(true);
    if (r.ok) {
      const d = r.snap.marks.find((m) => m.kind === "dart") as any;
      expect(d).toBeTruthy();
      expect(d.apex.x).toBeCloseTo(30, 6);
      expect(area(r.snap.outline)).toBeGreaterThan(20000);
    }
  });
  it("SBA is the reverse: smaller piece, no dart", () => {
    const r = run("sba", [P(30, 200), P(30, 0), P(80, 100), P(30, 100)], 10);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.snap.marks).toHaveLength(0);
      expect(area(r.snap.outline)).toBeLessThan(20000);
    }
  });
  it("swayback always takes out", () => {
    const a = run("swayback", [P(0, 100), P(100, 100), P(50, 20)], 8);
    const b = run("swayback", [P(0, 100), P(100, 100), P(50, 20)], -8);
    expect(a.ok && b.ok).toBe(true);
    if (a.ok && b.ok) {
      expect(area(a.snap.outline)).toBeLessThan(20000);
      expect(area(b.snap.outline)).toBeLessThan(20000);
    }
  });
  it("broad back adds, narrow back removes", () => {
    const broad = run("broadBack", [P(50, 0), P(50, 200), P(80, 100)], 6);
    const narrow = run("narrowBack", [P(50, 0), P(50, 200), P(80, 100)], -6);
    if (!broad.ok || !narrow.ok) throw 1;
    expect(area(broad.snap.outline)).toBeCloseTo(20000 + 6 * 200);
    expect(area(narrow.snap.outline)).toBeCloseTo(20000 - 6 * 200);
  });
  it("full bicep tapers to the hinge", () => {
    const r = run(
      "fullBicep",
      [P(50, 0), P(50, 200), P(80, 100), P(50, 60)],
      6,
    );
    expect(r.ok).toBe(true);
    if (r.ok) expect(area(r.snap.outline)).toBeGreaterThan(20000);
  });
  it("forward shoulder reshapes along the shoulder", () => {
    const sq = (id: string, amount: number) => {
      const r = buildWizardOp(id, {
        picks: [P(100, 0), P(0, 0)],
        amount,
        opts: {},
        grain: [P(50, 30), P(50, 100)],
      });
      if (!r.ok) throw new Error(r.error);
      return applyOp(snap(), r.op);
    };
    const fwd = sq("forwardShoulder", 6);
    if (!fwd.ok) throw 1;
    expect(area(fwd.snap.outline)).toBeCloseTo(20000 + 0.5 * 100 * 6, 0);
    const sloped = sq("slopedShoulder", 10);
    const square = sq("squareShoulder", 10);
    if (!sloped.ok || !square.ok) throw 1;
    // sloped lowers the tip (down the page), square raises it
    expect(sloped.snap.outline.some((p) => p.x === 100 && p.y === 10)).toBe(
      true,
    );
    expect(square.snap.outline.some((p) => p.x === 100 && p.y === -10)).toBe(
      true,
    );
  });
  it("auto side picks a point off the line, flip reverses", () => {
    const a = autoSidePoint(P(0, 100), P(100, 100), false);
    const b = autoSidePoint(P(0, 100), P(100, 100), true);
    expect(a.y).toBeGreaterThan(100);
    expect(b.y).toBeLessThan(100);
  });
  it("snapshotOf reads marks default", () => {
    expect(snapshotOf(piece()).marks).toEqual([]);
  });
});
