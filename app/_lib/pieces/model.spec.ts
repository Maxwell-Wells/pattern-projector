import { describe, expect, it } from "@jest/globals";
import { area, areaWithHoles, bounds } from "./geometry";
import {
  createRasterPiece,
  createShapePiece,
  duplicatePiece,
  layoutSignature,
  nextPieceNumber,
  reshapePiece,
} from "./create";
import {
  Material,
  MirrorRule,
  Piece,
  isMirroredCopy,
  isPieceFullyCut,
  materialKey,
  newCutRequirement,
  pieceCutTotals,
  resizeCutAt,
} from "./model";
import {
  PT_PER_CM,
  describeShape,
  shapeGeometry,
  toPt,
  validateShape,
  waistRadius,
} from "./shapes";
import {
  buildCuttingList,
  markNextCut,
  movePiece,
  nextUncutCopy,
  nextUncutPieceId,
  progress,
  setQuantity,
  stepPiece,
  unmarkLastCut,
} from "./cutting";
import {
  PIECES_STORAGE_VERSION,
  PiecesDoc,
  defaultPieceDisplaySettings,
  parseDoc,
  parseSettings,
  piecesStorageKey,
  serializeDoc,
} from "./storage";
import { initialPiecesState, piecesReducer } from "./reducer";

function piece(over: Partial<Piece> = {}): Piece {
  const p = createRasterPiece({
    outline: [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 100 },
    ],
    fileName: "f.pdf",
    method: "polygon",
    layoutSignature: "sig",
    pieces: [],
    now: 1,
  })!;
  return { ...p, ...over };
}

describe("model", () => {
  it("keeps cut marks when resizing", () => {
    expect(resizeCutAt([null, 5, null], 2)).toEqual([5, null]);
    expect(resizeCutAt([5], 3)).toEqual([5, null, null]);
  });

  it("knows mirrored copies of pairs", () => {
    const c = newCutRequirement({ quantity: 2, mirrorRule: MirrorRule.Pair });
    expect(isMirroredCopy(c, 0)).toBe(false);
    expect(isMirroredCopy(c, 1)).toBe(true);
    expect(isMirroredCopy({ ...c, mirrorRule: MirrorRule.Identical }, 1)).toBe(
      false,
    );
  });

  it("groups custom materials by name", () => {
    expect(
      materialKey({ material: Material.Custom, customMaterial: " Mesh " }),
    ).toBe("custom:mesh");
    expect(materialKey({ material: Material.Lining })).toBe("lining");
  });

  it("rejects tiny or degenerate raster pieces and numbers new ones", () => {
    expect(
      createRasterPiece({
        outline: [
          { x: 0, y: 0 },
          { x: 1, y: 0 },
          { x: 1, y: 1 },
        ],
        fileName: "",
        method: "lasso",
        layoutSignature: "",
        pieces: [],
      }),
    ).toBeNull();
    const a = piece();
    expect(a.number).toBe("1");
    expect(nextPieceNumber([a, { ...a, number: "7" }])).toBe("8");
    expect(a.placement).toEqual({ x: 50, y: 50, rotation: 0, mirrored: false });
  });

  it("duplicates uncut", () => {
    const a = markNextCut(piece(), null, 5);
    const d = duplicatePiece(a, [a], { x: 10, y: 0 });
    expect(d.id).not.toBe(a.id);
    expect(pieceCutTotals(d).cut).toBe(0);
    expect(d.placement.x).toBe(60);
  });

  it("builds a layout signature", () => {
    expect(
      layoutSignature({
        pageCount: 2,
        pageRange: "1-2",
        lineCount: 1,
        lineDirection: "Column",
        edgeInsets: { horizontal: 0, vertical: 0 },
      }),
    ).toBe('[2,"1-2",1,"Column",0,0]');
  });
});

describe("shapes", () => {
  it("converts units", () => {
    expect(toPt(1, "in")).toBe(72);
    expect(toPt(2.54, "cm")).toBeCloseTo(72);
  });

  it("builds rectangles and strips", () => {
    const r = shapeGeometry({ type: "rectangle", width: 100, height: 50 });
    expect(area(r.outline)).toBeCloseTo(5000);
    const s = shapeGeometry({
      type: "strip",
      width: 10,
      length: 200,
      bias: true,
    });
    expect(bounds(s.outline).width).toBeCloseTo(200);
    const [a, b] = s.grainline;
    expect(Math.abs(b.x - a.x)).toBeCloseTo(Math.abs(b.y - a.y)); // 45°
  });

  it("builds circles and circle-skirt rings", () => {
    const c = shapeGeometry({ type: "circle", radius: 100 });
    expect(Math.abs(area(c.outline) / (Math.PI * 100 * 100) - 1)).toBeLessThan(
      0.002,
    );
    const full = shapeGeometry({
      type: "ring",
      innerRadius: 50,
      length: 100,
      sweep: 360,
    });
    expect(areaWithHoles(full.outline, full.holes)).toBeCloseTo(
      Math.PI * (150 ** 2 - 50 ** 2),
      -2,
    );
    const half = shapeGeometry({
      type: "ring",
      innerRadius: 50,
      length: 100,
      sweep: 180,
    });
    expect(area(half.outline)).toBeCloseTo(
      (Math.PI * (150 ** 2 - 50 ** 2)) / 2,
      -2,
    );
    expect(half.holes).toEqual([]);
    expect(half.foldLine).not.toBeNull();
  });

  it("computes the waist radius", () => {
    const waist = 72 * PT_PER_CM;
    expect(waistRadius(waist, 360) / PT_PER_CM).toBeCloseTo(11.46, 2);
    expect(waistRadius(waist, 180)).toBeCloseTo(2 * waistRadius(waist, 360));
  });

  it("validates and describes", () => {
    expect(validateShape({ type: "circle", radius: 0 })).toBe(false);
    expect(validateShape({ type: "rectangle", width: 1, height: 2 })).toBe(
      true,
    );
    expect(
      describeShape(
        { type: "rectangle", width: toPt(8, "cm"), height: toPt(76, "cm") },
        "cm",
      ),
    ).toBe("8 cm × 76 cm");
  });

  it("reshapes a dimension piece", () => {
    const p = createShapePiece({
      shape: { type: "rectangle", width: 10, height: 10 },
      at: { x: 0, y: 0 },
      pieces: [],
    });
    const r = reshapePiece(p, { type: "rectangle", width: 20, height: 10 });
    expect(area(r.outline)).toBeCloseTo(200);
    expect(r.id).toBe(p.id);
  });
});

describe("cutting list and tracking", () => {
  const shell2 = newCutRequirement({
    id: "s",
    material: Material.Shell,
    quantity: 2,
    mirrorRule: MirrorRule.Pair,
  });
  const interfacing = newCutRequirement({
    id: "i",
    material: Material.Interfacing,
    quantity: 1,
  });
  const a = piece({
    id: "a",
    number: "1",
    name: "Front",
    cuts: [shell2, interfacing],
    onFold: false,
  });
  const b = piece({
    id: "b",
    number: "2",
    name: "Back",
    cuts: [newCutRequirement({ id: "s2", quantity: 1 })],
    onFold: true,
  });
  const c = piece({
    id: "c",
    number: "3",
    name: "Facing",
    cuts: [newCutRequirement({ id: "i2", material: Material.Interfacing })],
  });

  it("groups per material in order", () => {
    const list = buildCuttingList([a, b, c]);
    expect(list.map((g) => g.key)).toEqual(["shell", "interfacing"]);
    expect(list[0].entries.map((e) => e.name)).toEqual(["Front", "Back"]);
    expect(list[0].total).toBe(3);
    expect(list[1].entries.map((e) => e.number)).toEqual(["1", "3"]);
    expect(list[0].entries[1].onFold).toBe(true);
  });

  it("marks and unmarks copies and reports progress", () => {
    let p = markNextCut(a, "shell", 10);
    p = markNextCut(p, "shell", 20);
    expect(nextUncutCopy(p, "shell")).toBeNull();
    expect(nextUncutCopy(p, null)).toEqual({ cutId: "i", index: 0 });
    expect(progress([p, b, c], "shell")).toEqual({ cut: 2, total: 3 });
    expect(progress([p, b, c])).toEqual({ cut: 2, total: 5 });
    p = unmarkLastCut(p, null);
    expect(p.cuts[0].cutAt).toEqual([10, null]);
    p = markNextCut(markNextCut(markNextCut(p, null, 30), null, 40), null, 50);
    expect(isPieceFullyCut(p)).toBe(true);
  });

  it("steps through pieces in cutting order, per material", () => {
    expect(stepPiece([a, b, c], "a", 1)).toBe("b");
    expect(stepPiece([a, b, c], "a", -1)).toBe("c");
    expect(stepPiece([a, b, c], "a", 1, "interfacing")).toBe("c");
    expect(stepPiece([a, b, c], null, 1)).toBe("a");
    expect(stepPiece([], null, 1)).toBeNull();
    const cutB = markNextCut(b, null, 1);
    expect(nextUncutPieceId([a, cutB, c], "a")).toBe("c");
  });

  it("reorders and changes quantity", () => {
    expect(movePiece([a, b, c], "c", -2).map((p) => p.id)).toEqual([
      "c",
      "a",
      "b",
    ]);
    const q = setQuantity(markNextCut(a, "shell", 1), "s", 4);
    expect(q.cuts[0].cutAt).toEqual([1, null, null, null]);
  });
});

describe("storage", () => {
  it("round-trips and versions", () => {
    const p = createShapePiece({
      shape: { type: "ring", innerRadius: 30, length: 200, sweep: 360 },
      at: { x: 5, y: 6 },
      pieces: [],
    });
    const doc: PiecesDoc = {
      version: PIECES_STORAGE_VERSION,
      fileName: "x.pdf",
      pieces: [p, piece()],
      currentId: p.id,
      updatedAt: 3,
    };
    const back = parseDoc(serializeDoc(doc), "x.pdf");
    expect(back).toEqual(doc);
    expect(piecesStorageKey("x.pdf")).toBe("pieces:x.pdf");
  });

  it("survives corrupt data, dropping only bad pieces", () => {
    expect(parseDoc("{nope", "f").pieces).toEqual([]);
    expect(parseDoc(null, "f").fileName).toBe("f");
    const good = piece();
    const doc = parseDoc(
      JSON.stringify({
        version: 1,
        pieces: [good, { id: "bad" }, null],
        currentId: "gone",
      }),
      "f",
    );
    expect(doc.pieces).toHaveLength(1);
    expect(doc.currentId).toBeNull();
  });

  it("never drops cut marks when the stored quantity is smaller", () => {
    const raw = {
      ...piece(),
      cuts: [
        {
          id: "c",
          material: "shell",
          quantity: 1,
          mirrorRule: "pair",
          cutAt: [1, 2],
        },
      ],
    };
    const doc = parseDoc(JSON.stringify({ version: 1, pieces: [raw] }), "f");
    expect(doc.pieces[0].cuts[0].cutAt).toEqual([1, 2]);
    expect(doc.pieces[0].cuts[0].quantity).toBe(2);
  });

  it("parses settings with defaults and clamping", () => {
    expect(parseSettings(null)).toEqual(defaultPieceDisplaySettings());
    const s = parseSettings(
      JSON.stringify({
        labelSize: 100,
        cutStyle: "ghost",
        grainAxis: 90,
        sourcePage: "weird",
      }),
    );
    expect(s.labelSize).toBe(4);
    expect(s.cutStyle).toBe("ghost");
    expect(s.grainAxis).toBe(90);
    expect(s.sourcePage).toBe("hide");
  });
});

describe("reducer", () => {
  it("adds, updates, removes with undo, and tracks cuts", () => {
    let s = initialPiecesState("f");
    const p = piece({ id: "p" });
    s = piecesReducer(s, { type: "add", piece: p, select: true });
    expect(s.selectedId).toBe("p");
    expect(s.doc.currentId).toBe("p");
    s = piecesReducer(s, { type: "patch", id: "p", patch: { name: "Collar" } });
    expect(s.doc.pieces[0].name).toBe("Collar");
    s = piecesReducer(s, { type: "markCut", id: "p", now: 9 });
    expect(s.doc.pieces[0].cuts[0].cutAt).toEqual([9]);
    s = piecesReducer(s, { type: "remove", id: "p" });
    expect(s.doc.pieces).toHaveLength(0);
    expect(s.selectedId).toBeNull();
    s = piecesReducer(s, { type: "undoRemove" });
    expect(s.doc.pieces[0].cuts[0].cutAt).toEqual([9]);
    const rev = s.revision;
    s = piecesReducer(s, { type: "update", id: "p", update: (x) => x });
    expect(s.revision).toBe(rev);
  });

  it("loads a doc and restores the current piece", () => {
    const p = piece({ id: "p" });
    const s = piecesReducer(initialPiecesState("f"), {
      type: "load",
      doc: {
        version: 2,
        fileName: "g",
        pieces: [p],
        currentId: "p",
        updatedAt: 0,
      },
    });
    expect(s.selectedId).toBe("p");
    expect(s.doc.fileName).toBe("g");
  });
});
