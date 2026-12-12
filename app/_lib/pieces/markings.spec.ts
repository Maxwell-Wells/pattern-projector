import { describe, expect, it } from "@jest/globals";
import {
  Marking,
  buildMarking,
  buttonholeEnds,
  checklistProgress,
  currentMarking,
  defaultMarkingSettings,
  mirrorMarking,
  mirrorPoint,
  nextUndone,
  notchShapes,
  parseMarkingSettings,
  pointsNeeded,
  removeMarking,
  setDone,
  snapToOutline,
  stepMarking,
  suggestMethod,
  visibleInView,
  wrongSideView,
  addMarking,
  NotchParams,
} from "./markings";
import { createRasterPiece } from "./create";
import { Piece } from "./model";
import {
  migrateDoc,
  parseDoc,
  serializeDoc,
  PIECES_STORAGE_VERSION,
} from "./storage";

const square = [
  { x: 0, y: 0 },
  { x: 100, y: 0 },
  { x: 100, y: 100 },
  { x: 0, y: 100 },
];

function mk(): Piece {
  const p = createRasterPiece({
    outline: square,
    fileName: "f",
    method: "polygon",
    layoutSignature: "s",
    pieces: [],
  });
  if (!p) throw new Error("no piece");
  return p;
}

const params: NotchParams = {
  style: "snip",
  depth: 10,
  allowance: 20,
  spacing: 4,
  triangleWidth: 6,
  triangleHeight: 8,
};

describe("mirroring", () => {
  it("mirrors points and is an involution", () => {
    expect(mirrorPoint({ x: 30, y: 7 }, 50)).toEqual({ x: 70, y: 7 });
    const marks: Marking[] = [
      {
        id: "a",
        type: "notch",
        at: { x: 0, y: 40 },
        normal: { x: -1, y: 0 },
        count: 2,
      },
      { id: "b", type: "dot", at: { x: 10, y: 20 }, drill: true },
      {
        id: "c",
        type: "buttonhole",
        at: { x: 20, y: 30 },
        length: 20,
        angle: 30,
      },
      {
        id: "d",
        type: "dart",
        legs: [
          { x: 10, y: 0 },
          { x: 30, y: 0 },
        ],
        point: { x: 20, y: 50 },
      },
      {
        id: "e",
        type: "pleat",
        kind: "tuck",
        fold: [
          { x: 1, y: 2 },
          { x: 3, y: 4 },
        ],
        placement: [
          { x: 5, y: 6 },
          { x: 7, y: 8 },
        ],
      },
      { id: "f", type: "pocket", points: square },
    ];
    for (const m of marks) {
      expect(mirrorMarking(mirrorMarking(m, 42), 42)).toEqual(m);
    }
  });
  it("mirrors a notch normal and the buttonhole angle", () => {
    const n = mirrorMarking(
      {
        id: "a",
        type: "notch",
        at: { x: 0, y: 40 },
        normal: { x: -1, y: 0 },
        count: 1,
      },
      50,
    );
    expect(n).toMatchObject({ at: { x: 100, y: 40 }, normal: { x: 1, y: 0 } });
    const b = mirrorMarking(
      {
        id: "b",
        type: "buttonhole",
        at: { x: 20, y: 30 },
        length: 10,
        angle: 0,
      },
      50,
    );
    const ends = buttonholeEnds(b as any);
    expect(ends[0].x).toBeCloseTo(85);
    expect(ends[1].x).toBeCloseTo(75);
  });
  it("wrong-side view mirrors outline and marks but keeps the originals", () => {
    let p = mk();
    p = addMarking(p, {
      id: "d",
      type: "dot",
      at: { x: 10, y: 20 },
      drill: false,
    });
    const v = wrongSideView(p);
    expect(v.markings![0]).toMatchObject({ at: { x: 90, y: 20 } });
    expect(v.outline.map((q) => q.x).sort((a, b) => a - b)).toEqual([
      0, 0, 100, 100,
    ]);
    expect(p.markings![0]).toMatchObject({ at: { x: 10, y: 20 } });
  });
});

describe("snapToOutline", () => {
  it("snaps to the nearest edge with an outward normal", () => {
    const s = snapToOutline({ x: 40, y: 8 }, square)!;
    expect(s.point).toEqual({ x: 40, y: 0 });
    expect(s.normal.x).toBeCloseTo(0);
    expect(s.normal.y).toBeCloseTo(-1);
    const r = snapToOutline({ x: 120, y: 50 }, square)!;
    expect(r.point).toEqual({ x: 100, y: 50 });
    expect(r.normal.x).toBeCloseTo(1);
  });
  it("is orientation independent", () => {
    const rev = [...square].reverse();
    const s = snapToOutline({ x: 50, y: 99 }, rev)!;
    expect(s.normal.y).toBeCloseTo(1);
  });
  it("points into the hole for hole edges and respects max distance", () => {
    const hole = [
      { x: 40, y: 40 },
      { x: 60, y: 40 },
      { x: 60, y: 60 },
      { x: 40, y: 60 },
    ];
    const s = snapToOutline({ x: 50, y: 45 }, square, [hole])!;
    expect(s.ring).toBe(1);
    expect(s.normal.y).toBeCloseTo(1);
    expect(snapToOutline({ x: 50, y: 50 }, square, [], 10)).toBeNull();
  });
});

describe("notch shapes", () => {
  const base = { at: { x: 50, y: 0 }, normal: { x: 0, y: -1 } };
  it("snips go into the piece and are limited to half the allowance", () => {
    const s = notchShapes({ ...base, count: 1 }, { ...params, depth: 12 });
    expect(s.clamped).toBe(true);
    expect(s.depth).toBe(10);
    expect(notchShapes({ ...base, count: 1 }, params).clamped).toBe(false);
    const line = s.lines[0];
    expect(line[0]).toEqual({ x: 50, y: 0 });
    expect(line[1].y).toBeCloseTo(10);
    const deep = notchShapes({ ...base, count: 1 }, { ...params, depth: 30 });
    expect(deep.clamped).toBe(true);
    expect(deep.depth).toBe(10);
    const ok = notchShapes({ ...base, count: 1 }, { ...params, depth: 6 });
    expect(ok.clamped).toBe(false);
  });
  it("makes one, two or three marks centred on the point", () => {
    for (const count of [1, 2, 3] as const) {
      const s = notchShapes({ ...base, count }, { ...params, depth: 5 });
      expect(s.lines).toHaveLength(count);
      const xs = s.lines.map((l) => l[0].x);
      expect(xs.reduce((a, b) => a + b, 0) / count).toBeCloseTo(50);
    }
  });
  it("outward triangles point away from the piece", () => {
    const s = notchShapes(
      { ...base, count: 2 },
      { ...params, style: "triangle" },
    );
    expect(s.polygons).toHaveLength(2);
    expect(s.polygons[0][2].y).toBeCloseTo(-8);
    expect(s.lines).toHaveLength(0);
  });
  it("pattern ticks straddle the edge and are not clamped", () => {
    const s = notchShapes(
      { ...base, count: 1 },
      { ...params, style: "pattern", depth: 30 },
    );
    expect(s.clamped).toBe(false);
    expect(s.lines[0][1].y).toBeCloseTo(30);
    expect(s.lines[0][0].y).toBeLessThan(0);
  });
});

describe("building markings", () => {
  const ctx = { outline: square };
  it("needs the right number of points", () => {
    expect(pointsNeeded("dart")).toBe(3);
    expect(pointsNeeded("tuck")).toBe(4);
    expect(buildMarking("dart", [{ x: 0, y: 0 }], ctx)).toBeNull();
  });
  it("snaps notches onto the outline", () => {
    const m = buildMarking("notch2", [{ x: 30, y: 6 }], ctx)!;
    expect(m).toMatchObject({ type: "notch", count: 2, at: { x: 30, y: 0 } });
  });
  it("builds buttonholes from two points", () => {
    const m = buildMarking(
      "buttonhole",
      [
        { x: 10, y: 10 },
        { x: 10, y: 30 },
      ],
      ctx,
    ) as any;
    expect(m.length).toBeCloseTo(20);
    expect(m.angle).toBeCloseTo(90);
    expect(m.at).toEqual({ x: 10, y: 20 });
  });
  it("drill and text", () => {
    expect(buildMarking("drill", [{ x: 1, y: 1 }], ctx)).toMatchObject({
      drill: true,
    });
    expect(
      buildMarking("text", [{ x: 1, y: 1 }], { ...ctx, text: " hi " }),
    ).toMatchObject({ text: "hi" });
  });
});

describe("checklist", () => {
  function withMarks(): Piece {
    let p = mk();
    for (const id of ["a", "b", "c"]) {
      p = addMarking(p, { id, type: "dot", at: { x: 1, y: 1 }, drill: false });
    }
    return addMarking(p, {
      id: "pl",
      type: "placement",
      line: [
        { x: 0, y: 0 },
        { x: 5, y: 5 },
      ],
    });
  }
  it("tracks progress and the current mark", () => {
    let p = withMarks();
    expect(currentMarking(p, "marks", null)!.id).toBe("a");
    p = setDone(p, "a", true);
    expect(currentMarking(p, "marks", null)!.id).toBe("b");
    expect(currentMarking(p, "marks", "c")!.id).toBe("c");
    expect(checklistProgress(p)).toEqual({ done: 1, total: 4 });
    expect(checklistProgress(p, "placement")).toEqual({ done: 0, total: 1 });
    expect(nextUndone(p, "marks", "b")).toBe("c");
    p = setDone(setDone(setDone(p, "b", true), "c", true), "pl", true);
    expect(nextUndone(p, "marks", "c")).toBeNull();
    p = setDone(p, "a", false);
    expect(nextUndone(p, "marks", "pl")).toBe("a");
  });
  it("steps with wrap-around and filters by view", () => {
    const p = withMarks();
    expect(stepMarking(p, "marks", "pl", 1)).toBe("a");
    expect(stepMarking(p, "marks", "a", -1)).toBe("pl");
    expect(stepMarking(p, "placement", null, 1)).toBe("pl");
    expect(visibleInView(p.markings![0], "placement")).toBe(false);
  });
  it("removing a mark drops its tick", () => {
    let p = setDone(withMarks(), "a", true);
    p = removeMarking(p, "a");
    expect(p.markingsDone).toEqual([]);
    expect(p.markings).toHaveLength(3);
  });
});

describe("guidance", () => {
  it("chooses by fabric and mark type", () => {
    expect(suggestMethod("leather", "dot")!.method).toBe("awl");
    expect(suggestMethod("pile", "dot")!.method).toBe("tack");
    expect(suggestMethod("wool", "dart")!.method).toBe("chalk");
    const heat = suggestMethod("cotton", "dart")!;
    expect(heat).toEqual({ method: "heatPen", testFirst: true });
    expect(suggestMethod("silk", "pleat")!.method).toBe("threadTrace");
    expect(suggestMethod("any", "notch")!.method).toBe("snip");
    expect(suggestMethod("knit", "notch")!.method).toBe("triangle");
    expect(suggestMethod("any", "notch", "triangle")!.method).toBe("triangle");
    expect(suggestMethod("cotton", "text")).toBeNull();
  });
});

describe("settings and storage", () => {
  it("parses settings defensively", () => {
    expect(parseMarkingSettings("nope")).toEqual(defaultMarkingSettings());
    const s = parseMarkingSettings(
      JSON.stringify({ notchStyle: "bogus", symbolScale: 99, fabric: "wool" }),
    );
    expect(s.notchStyle).toBe("snip");
    expect(s.symbolScale).toBe(4);
    expect(s.fabric).toBe("wool");
  });
  it("round-trips markings, progress and wrong side", () => {
    let p = mk();
    p = addMarking(p, {
      id: "x",
      type: "text",
      at: { x: 5, y: 5 },
      text: "hello",
    });
    p = setDone({ ...p, wrongSide: true }, "x", true);
    const doc = parseDoc(
      serializeDoc({
        version: PIECES_STORAGE_VERSION,
        fileName: "f",
        pieces: [p],
        currentId: null,
        updatedAt: 0,
      }),
      "f",
    );
    expect(doc.pieces[0].markings).toEqual(p.markings);
    expect(doc.pieces[0].markingsDone).toEqual(["x"]);
    expect(doc.pieces[0].wrongSide).toBe(true);
  });
  it("migrates version 1 data and drops bad markings and stale ticks", () => {
    const p = mk();
    const v1 = { ...p } as any;
    delete v1.markings;
    delete v1.markingsDone;
    delete v1.wrongSide;
    const doc = migrateDoc({ version: 1, pieces: [v1], currentId: null }, "f");
    expect(doc.version).toBe(PIECES_STORAGE_VERSION);
    expect(doc.pieces[0].markings ?? []).toEqual([]);
    const messy = {
      ...p,
      markings: [
        { id: "ok", type: "dot", at: { x: 1, y: 2 }, drill: false },
        { id: "bad", type: "dot", at: { x: "z" } },
        { id: "ok", type: "dot", at: { x: 3, y: 4 } },
        { type: "nonsense" },
      ],
      markingsDone: ["ok", "gone"],
    };
    const d2 = migrateDoc({ version: 2, pieces: [messy] }, "f");
    expect(d2.pieces[0].markings).toHaveLength(1);
    expect(d2.pieces[0].markingsDone).toEqual(["ok"]);
  });
});
