import {
  PIECES_STORAGE_VERSION,
  createShapePiece,
  migrateDoc,
  parseDoc,
  serializeDoc,
} from "./index";
import type { Piece } from "./model";

function basePiece(): Piece {
  return createShapePiece({
    shape: { type: "rectangle", width: 72, height: 144 },
    at: { x: 100, y: 100 },
    pieces: [],
    now: 1,
  });
}

function v1Doc(pieces: any[]) {
  return {
    version: 1,
    fileName: "a.pdf",
    pieces,
    currentId: pieces[0]?.id ?? null,
    updatedAt: 5,
  };
}

describe("pieces storage schema", () => {
  it("is at version 2", () => {
    expect(PIECES_STORAGE_VERSION).toBe(2);
  });

  it("migrates a plain v1 document (piece model)", () => {
    const p = basePiece();
    const doc = migrateDoc(v1Doc([p]), "a.pdf");
    expect(doc.version).toBe(2);
    expect(doc.pieces).toHaveLength(1);
    expect(doc.pieces[0].id).toBe(p.id);
    expect(doc.pieces[0].markings).toBeUndefined();
    expect(doc.pieces[0].wrongSide).toBeUndefined();
    expect(doc.currentId).toBe(p.id);
    expect(doc.updatedAt).toBe(5);
  });

  it("keeps seam-allowance fields and derived-piece links from v1", () => {
    const p: any = {
      ...basePiece(),
      seam: { default: 1, edges: {} },
      derived: {
        sourceId: "src",
        kind: "lining",
        params: {},
        sourceSig: "sig",
      },
    };
    const doc = migrateDoc(v1Doc([p]), "a.pdf");
    expect(doc.pieces[0].derived?.sourceId).toBe("src");
    expect(doc.pieces[0].generated).toBeUndefined();
  });

  it("moves v1 alteration provenance from derived to generated", () => {
    const p: any = {
      ...basePiece(),
      derived: { kind: "grade", from: ["a", "b"], note: "size 12" },
    };
    const raw = migrateDoc(v1Doc([p]), "a.pdf");
    expect(raw.pieces[0].derived).toBeUndefined();
    expect(raw.pieces[0].generated).toEqual({
      kind: "grade",
      from: ["a", "b"],
      note: "size 12",
    });
  });

  it("reads v2 documents written by the marking feature", () => {
    const p: any = {
      ...basePiece(),
      markings: [{ id: "m1", type: "dot", at: { x: 1, y: 2 } }],
      markingsDone: ["m1", "gone"],
      wrongSide: true,
    };
    const json = JSON.stringify({ ...v1Doc([p]), version: 2 });
    const doc = parseDoc(json, "a.pdf");
    expect(doc.version).toBe(2);
    expect(doc.pieces[0].wrongSide).toBe(true);
    // Done ids that refer to no marking are dropped.
    expect(doc.pieces[0].markingsDone ?? []).not.toContain("gone");
  });

  it("round-trips the current version unchanged", () => {
    const p: Piece = {
      ...basePiece(),
      generated: { kind: "blend", from: ["x"], note: "" },
      wrongSide: true,
    };
    const doc = migrateDoc(v1Doc([p]), "a.pdf");
    const again = parseDoc(serializeDoc(doc), "a.pdf");
    expect(again).toEqual(doc);
  });

  it("falls back to an empty document for garbage", () => {
    expect(parseDoc("{not json", "a.pdf").pieces).toEqual([]);
    expect(parseDoc(null, "a.pdf").version).toBe(2);
  });
});
