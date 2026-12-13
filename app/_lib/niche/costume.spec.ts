import { describe, expect, it } from "@jest/globals";
import { createShapePiece } from "../pieces/create";
import { markNextCut } from "../pieces/cutting";
import {
  UNASSIGNED,
  matchesPerformer,
  performerNames,
  cutAgainPiece,
} from "./costume";

const mk = (performer?: string) => {
  const p = createShapePiece({
    shape: { type: "rectangle", width: 10, height: 10 },
    at: { x: 0, y: 0 },
    pieces: [],
  });
  return performer ? { ...p, niche: { performer } } : p;
};

describe("performer filter", () => {
  it("matches case-insensitively, unassigned and all", () => {
    const a = mk("Ann");
    const n = mk();
    expect(matchesPerformer(a, null)).toBe(true);
    expect(matchesPerformer(a, "ann")).toBe(true);
    expect(matchesPerformer(a, "Bob")).toBe(false);
    expect(matchesPerformer(n, UNASSIGNED)).toBe(true);
    expect(matchesPerformer(a, UNASSIGNED)).toBe(false);
    expect(matchesPerformer(n, "Ann")).toBe(false);
  });
  it("lists distinct names", () => {
    expect(
      performerNames([mk("bob"), mk("Ann"), mk("Bob"), mk()], ["Cy", "ann"]),
    ).toEqual(["ann", "bob", "Cy"]);
  });
});

describe("cutAgainPiece", () => {
  it("resets cut marks, counts and appends a note", () => {
    let p = mk("Ann");
    p = markNextCut(p, null, 1000);
    expect(p.cuts[0].cutAt[0]).toBe(1000);
    const r = cutAgainPiece(p, "take in 2 cm", Date.UTC(2026, 0, 5));
    expect(r.cuts[0].cutAt).toEqual([null]);
    expect(r.niche?.cutAgainCount).toBe(1);
    expect(r.niche?.performer).toBe("Ann");
    expect(r.notes).toBe("Cut again 1 (2026-01-05): take in 2 cm");
    const r2 = cutAgainPiece(r, "", Date.UTC(2026, 0, 6));
    expect(r2.niche?.cutAgainCount).toBe(2);
    expect(r2.notes.split("\n")).toHaveLength(2);
  });
});
