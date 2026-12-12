import { describe, expect, it } from "@jest/globals";
import { Piece, Pt } from "../model";
import { createRasterPiece } from "../create";
import { emptyDoc, parseDoc, serializeDoc } from "../storage";
import { commitOp } from "./history";
import { buildWizardOp } from "./wizards";
import { applyOp } from "./ops";

const P = (x: number, y: number): Pt => ({ x, y });
function altered(): Piece {
  const p = createRasterPiece({
    outline: [P(0, 0), P(100, 0), P(100, 200), P(0, 200)],
    fileName: "f",
    method: "polygon",
    layoutSignature: "s",
    pieces: [],
  }) as Piece;
  const withMark: Piece = {
    ...p,
    marks: [{ id: "n", kind: "notch", at: P(100, 150), label: "hip" }],
    reviewFlags: [
      {
        id: "f",
        fromPieceId: "x",
        fromName: "Front",
        kind: "seam",
        data: { pair: "side", after: 12 },
        at: 3,
      },
    ],
    generated: { kind: "grade", from: ["a"], note: "+1" },
  };
  const r = buildWizardOp("lengthen", {
    picks: [P(0, 100), P(100, 100), P(50, 150)],
    amount: 20,
    opts: {},
    grain: null,
  });
  if (!r.ok) throw 1;
  const c = commitOp(withMark, r.op);
  if (!c.ok) throw 1;
  return c.piece;
}
const roundTrip = (pieces: Piece[]) =>
  parseDoc(serializeDoc({ ...emptyDoc("f"), pieces }), "f").pieces;

describe("stored alteration data", () => {
  it("survives a save and load with history, marks, flags and derived info", () => {
    const p = altered();
    const [q] = roundTrip([p]);
    expect(q.alteration?.ops).toHaveLength(1);
    expect(q.alteration?.cursor).toBe(1);
    expect(q.alteration?.base.outline).toEqual(p.alteration?.base.outline);
    expect(q.marks).toEqual(p.marks);
    expect(q.reviewFlags).toEqual(p.reviewFlags);
    expect(q.generated).toEqual(p.generated);
    expect(q.outline).toEqual(p.outline);
  });
  it("leaves pieces without alterations exactly as before", () => {
    const p = createRasterPiece({
      outline: [P(0, 0), P(10, 0), P(10, 10), P(0, 10)],
      fileName: "f",
      method: "polygon",
      layoutSignature: "s",
      pieces: [],
    }) as Piece;
    const [q] = roundTrip([p]);
    expect("marks" in q).toBe(false);
    expect("alteration" in q).toBe(false);
  });
  it("drops history from a broken operation onward and clamps the cursor", () => {
    const p = altered();
    const json = JSON.parse(serializeDoc({ ...emptyDoc("f"), pieces: [p] }));
    const op = json.pieces[0].alteration.ops[0];
    json.pieces[0].alteration.ops = [op, { id: "x", type: "bogus" }, op];
    json.pieces[0].alteration.cursor = 3;
    const [q] = parseDoc(JSON.stringify(json), "f").pieces;
    expect(q.alteration?.ops).toHaveLength(1);
    expect(q.alteration?.cursor).toBe(1);
  });
  it("ignores an alteration with an unusable base and bad marks", () => {
    const p = altered();
    const json = JSON.parse(serializeDoc({ ...emptyDoc("f"), pieces: [p] }));
    json.pieces[0].alteration.base = { outline: [] };
    json.pieces[0].marks = [
      { id: "a", kind: "notch", at: { x: "no" } },
      { id: "b", kind: "weird" },
    ];
    const [q] = parseDoc(JSON.stringify(json), "f").pieces;
    expect(q.alteration).toBeUndefined();
    expect(q.marks).toBeUndefined();
  });
  it("a malformed op that slipped through fails safely instead of throwing", () => {
    const r = applyOp(
      {
        outline: [P(0, 0), P(1, 0), P(1, 1)],
        holes: [],
        grainline: null,
        foldLine: null,
        marks: [],
      },
      { id: "1", label: "", type: "slash" } as any,
    );
    expect(r.ok).toBe(false);
  });
});
