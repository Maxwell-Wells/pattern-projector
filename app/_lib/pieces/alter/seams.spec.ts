import { describe, expect, it } from "@jest/globals";
import { Piece, Pt } from "../model";
import { createRasterPiece } from "../create";
import { commitOp } from "./history";
import { buildWizardOp } from "./wizards";
import {
  SeamPair,
  addFlag,
  dismissFlag,
  edgeFromPoints,
  edgeOf,
  reviewFlagsFor,
  seamImpacts,
  walkPair,
  walkSeam,
} from "./seams";
import { Mark } from "./types";

const P = (x: number, y: number): Pt => ({ x, y });
const pt = (id: string, x: number, y: number): Mark => ({
  id,
  kind: "point",
  at: P(x, y),
});
const notch = (id: string, x: number, y: number, label?: string): Mark => ({
  id,
  kind: "notch",
  at: P(x, y),
  label,
});

function rectPiece(h: number, marks: Mark[], name = "p"): Piece {
  const p = createRasterPiece({
    outline: [P(0, 0), P(100, 0), P(100, h), P(0, h)],
    fileName: "f",
    method: "polygon",
    layoutSignature: "s",
    pieces: [],
  }) as Piece;
  return { ...p, name, marks: [pt("s", 100, 0), pt("e", 100, h), ...marks] };
}
const ref = (pieceId: string) => ({ pieceId, fromMark: "s", toMark: "e" });

describe("edges", () => {
  it("measures an edge and finds notches on it", () => {
    const e = edgeFromPoints(
      [P(0, 0), P(100, 0), P(100, 200), P(0, 200)],
      P(100, 0),
      P(100, 200),
      false,
      [notch("a", 100, 50), notch("b", 100, 150), notch("c", 50, 0)],
    );
    expect(e.length).toBeCloseTo(200);
    expect(e.notches.map((n) => n.s)).toEqual([50, 150]);
  });
  it("walks the other way round when asked", () => {
    const e = edgeFromPoints(
      [P(0, 0), P(100, 0), P(100, 200), P(0, 200)],
      P(100, 0),
      P(100, 200),
      true,
    );
    expect(e.length).toBeCloseTo(100 + 100 + 200);
  });
  it("reads an edge from marks and reports missing marks", () => {
    const p = rectPiece(200, []);
    const r = edgeOf(p, ref(p.id));
    expect(r.ok && r.edge.length).toBeCloseTo(200);
    expect(edgeOf(p, { ...ref(p.id), toMark: "zz" }).ok).toBe(false);
  });
});

describe("walkSeam", () => {
  const edge = (len: number, ns: [number, string?][]) => ({
    chain: [P(0, 0), P(0, len)],
    length: len,
    notches: ns.map(([s, label], i) => ({ id: "n" + i, label, s })),
  });
  const opts = { reverseB: null as boolean | null, intent: "match" as const };
  it("reports the difference and ratio", () => {
    const w = walkSeam(edge(200, []), edge(190, []), opts);
    expect(w.diff).toBeCloseTo(10);
    expect(w.ratio).toBeCloseTo(200 / 190);
    expect(w.status).toBe("mismatch");
    expect(w.matchedBy).toBe("none");
    expect(w.segments).toHaveLength(1);
  });
  it("accepts equal lengths within tolerance", () => {
    expect(walkSeam(edge(200, []), edge(200.5, []), opts).status).toBe("match");
  });
  it("distributes the ease between notches", () => {
    const w = walkSeam(
      edge(200, [[50], [150]]),
      edge(210, [[50], [160]]),
      opts,
    );
    expect(w.matchedBy).toBe("order");
    expect(w.segments.map((s) => s.diff)).toEqual([0, -10, 0]);
    expect(w.segments[1].share).toBeCloseTo(1);
    expect(w.segments[1].ratio).toBeCloseTo(100 / 110);
  });
  it("detects that the second edge runs the other way", () => {
    const w = walkSeam(
      edge(200, [[50], [120]]),
      edge(200, [[80], [150]]),
      opts,
    );
    expect(w.reversedB).toBe(true);
    expect(w.segments.map((s) => s.diff.toFixed(1))).toEqual([
      "0.0",
      "0.0",
      "0.0",
    ]);
  });
  it("respects an explicit direction", () => {
    const w = walkSeam(edge(200, [[50]]), edge(200, [[150]]), {
      ...opts,
      reverseB: false,
    });
    expect(w.reversedB).toBe(false);
    expect(w.segments[0].diff).toBeCloseTo(-100);
  });
  it("matches by label when all notches are labelled", () => {
    const w = walkSeam(
      edge(200, [
        [50, "bust"],
        [150, "waist"],
      ]),
      edge(200, [
        [50, "bust"],
        [150, "waist"],
      ]),
      { ...opts, reverseB: false },
    );
    expect(w.matchedBy).toBe("labels");
    expect(w.segments[0].label).toBe("bust");
  });
  it("falls back to the whole seam when notch counts differ", () => {
    const w = walkSeam(edge(200, [[50]]), edge(200, [[50], [100]]), opts);
    expect(w.matchedBy).toBe("none");
    expect(w.segments).toHaveLength(1);
  });
  it("treats sleeve cap ease as intended, not an error", () => {
    const e = { ...opts, intent: "ease" as const };
    expect(walkSeam(edge(210, []), edge(200, []), e).status).toBe("ease");
    expect(
      walkSeam(edge(210, []), edge(200, []), { ...e, easeMin: 5, easeMax: 20 })
        .status,
    ).toBe("easeOk");
    expect(
      walkSeam(edge(230, []), edge(200, []), { ...e, easeMin: 5, easeMax: 20 })
        .status,
    ).toBe("easeOutOfRange");
    expect(
      walkSeam(edge(200, []), edge(200, []), { ...e, easeMin: 5, easeMax: 20 })
        .status,
    ).toBe("easeOutOfRange");
  });
  it("handles a zero length edge", () => {
    const w = walkSeam(edge(100, []), edge(0, []), opts);
    expect(w.ratio).toBe(Infinity);
  });
});

describe("alteration impact on seams", () => {
  const front = rectPiece(200, [notch("n1", 100, 100)], "Front");
  const back = rectPiece(200, [notch("n2", 100, 100)], "Back");
  const pair: SeamPair = {
    id: "sp",
    name: "Side seam",
    a: ref(front.id),
    b: ref(back.id),
    reverseB: false,
    intent: "match",
  };
  const lengthened = (() => {
    const r = buildWizardOp("lengthen", {
      picks: [P(0, 100), P(100, 100), P(50, 150)],
      amount: 20,
      opts: { trueDist: 0 },
      grain: null,
    });
    if (!r.ok) throw 1;
    const c = commitOp(front, r.op);
    if (!c.ok) throw 1;
    return c.piece;
  })();
  it("walks a pair across two pieces", () => {
    const r = walkPair(pair, [front, back]);
    expect(r.ok && r.walk.status).toBe("match");
    expect(walkPair(pair, [front]).ok).toBe(false);
  });
  it("reports the new difference after lengthening one side", () => {
    const imp = seamImpacts([front, back], [pair], front, lengthened);
    expect(imp).toHaveLength(1);
    expect(imp[0].before.status).toBe("match");
    expect(imp[0].after.status).toBe("mismatch");
    expect(imp[0].after.diff).toBeCloseTo(20);
    expect(imp[0].change).toBeCloseTo(20);
    expect(imp[0].other.id).toBe(back.id);
  });
  it("moves the notch with the geometry so the seam still walks", () => {
    const imp = seamImpacts([front, back], [pair], front, lengthened);
    // notch at y=100 is on the cut line: it stays with the fixed part
    expect(imp[0].after.segments).toHaveLength(2);
  });
  it("flags the other piece when the seam no longer fits", () => {
    const imp = seamImpacts([front, back], [pair], front, lengthened);
    const flags = reviewFlagsFor(
      imp,
      [],
      [front, back],
      lengthened,
      "lengthen",
      1,
    );
    expect(flags).toHaveLength(1);
    expect(flags[0].pieceId).toBe(back.id);
    expect(flags[0].flag.kind).toBe("seam");
    expect(flags[0].flag.data.after).toBeCloseTo(20);
  });
  it("does not flag when the seam still fits", () => {
    const imp = seamImpacts([front, back], [pair], front, front);
    expect(reviewFlagsFor(imp, [], [front, back], front, "x", 1)).toHaveLength(
      0,
    );
  });
  it("flags linked pieces such as a facing", () => {
    const facing = rectPiece(50, [], "Facing");
    const flags = reviewFlagsFor(
      [],
      [facing.id, "gone", front.id],
      [front, facing],
      front,
      "lengthen",
      1,
    );
    expect(flags).toHaveLength(1);
    expect(flags[0].flag.kind).toBe("link");
  });
  it("replaces an earlier identical flag and dismisses by id", () => {
    const imp = seamImpacts([front, back], [pair], front, lengthened);
    const [f] = reviewFlagsFor(
      imp,
      [],
      [front, back],
      lengthened,
      "lengthen",
      1,
    );
    const once = addFlag(back, f.flag);
    const twice = addFlag(once, { ...f.flag, id: "other", at: 2 });
    expect(twice.reviewFlags).toHaveLength(1);
    expect(dismissFlag(twice, "other").reviewFlags).toHaveLength(0);
  });
});
