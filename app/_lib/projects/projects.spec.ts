import { describe, expect, it } from "@jest/globals";
import { createShapePiece } from "@/_lib/pieces/create";
import { IDENTITY, scaling, rotation } from "@/_lib/pieces/geometry";
import {
  Material,
  MirrorRule,
  Nap,
  Piece,
  newCutRequirement,
} from "@/_lib/pieces/model";
import { setQuantity, markNextCut } from "@/_lib/pieces/cutting";
import { serializeDoc, emptyDoc } from "@/_lib/pieces/storage";
import {
  KeyValueStorage,
  Project,
  addNote,
  diffVersions,
  libraryTags,
  newProject,
  notesForPiece,
  parseProject,
  parseTagInput,
  readFileState,
  restoreVersion,
  searchProjects,
  snapshotVersion,
  uniqueFileName,
  writeFileState,
} from "./model";
import {
  buildExport,
  parseExport,
  prepareImport,
  projectBlobIds,
} from "./transfer";
import {
  addToBundle,
  bundleEntries,
  itemKey,
  suggestBundles,
  toggleChecked,
  unassignedItems,
} from "./bundles";
import { sessionSummary } from "./summary";
import { highlightHtml, splitReferences } from "./references";
import { pieceWarnings, dismiss } from "./warnings";
import { chalkPlacement, chalkText, edgesByLength, grainGlyph } from "./chalk";
import { buildLabelPdf, buildLabels, pdfSafe, SHEET_PRESETS } from "./labels";
import { blockCornersLayout, fitInBlock, makeRecutCopy } from "./recut";

class MemStorage implements KeyValueStorage {
  m = new Map<string, string>();
  getItem(k: string) {
    return this.m.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    this.m.set(k, v);
  }
  removeItem(k: string) {
    this.m.delete(k);
  }
}

function rect(name: string, extra: Partial<Piece> = {}): Piece {
  const p = createShapePiece({
    shape: { type: "rectangle", width: 144, height: 72 },
    at: { x: 100, y: 100 },
    pieces: [],
    name,
  });
  return { ...p, ...extra };
}

function withProject(): { p: Project; s: MemStorage } {
  const s = new MemStorage();
  let p = newProject("Dress");
  p = {
    ...p,
    files: [
      {
        id: "f1",
        name: "dress.pdf",
        blobId: "b1",
        mime: "application/pdf",
        size: 3,
        addedAt: 1,
      },
    ],
    activeFileId: "f1",
  };
  return { p, s };
}

describe("project parsing", () => {
  it("rejects junk and fills defaults", () => {
    expect(parseProject(null)).toBeNull();
    expect(parseProject({})).toBeNull();
    const p = parseProject({
      id: "x",
      name: 5,
      tags: ["a", "A", " b "],
      files: [{ id: 1 }],
    });
    expect(p?.name).toBe("Untitled project");
    expect(p?.tags).toEqual(["a", "b"]);
    expect(p?.files).toEqual([]);
  });

  it("round-trips a full project and reads newer versions best-effort", () => {
    const { p } = withProject();
    const withNote = addNote(p, { kind: "project" }, "hello", ["ph1"]);
    const parsed = parseProject(
      JSON.parse(JSON.stringify({ ...withNote, version: 99 })),
    );
    expect(parsed?.notes[0].text).toBe("hello");
    expect(parsed?.notes[0].photoIds).toEqual(["ph1"]);
    expect(parsed?.version).toBe(1);
  });

  it("drops empty notes and unknown note scopes", () => {
    const p = parseProject({
      id: "x",
      notes: [
        { id: "n", text: "  ", photoIds: [] },
        { id: "m", text: "ok", scope: { kind: "zzz" } },
      ],
    });
    expect(p?.notes.length).toBe(1);
    expect(p?.notes[0].scope.kind).toBe("project");
  });
});

describe("file names", () => {
  it("makes names unique with a counter before the extension", () => {
    expect(uniqueFileName("a.pdf", ["b.pdf"])).toBe("a.pdf");
    expect(uniqueFileName("a.pdf", ["A.pdf"])).toBe("a (2).pdf");
    expect(uniqueFileName("a.pdf", ["a.pdf", "a (2).pdf"])).toBe("a (3).pdf");
    expect(uniqueFileName("noext", ["noext"])).toBe("noext (2)");
  });
});

describe("versions", () => {
  it("snapshots and restores per-file state, keeping a backup", () => {
    const { p, s } = withProject();
    const a = { ...rect("Front"), id: "p1" };
    s.setItem(
      "pieces:dress.pdf",
      serializeDoc({ ...emptyDoc("dress.pdf"), pieces: [a] }),
    );
    s.setItem("lineThickness:dress.pdf", "3");
    const v1 = snapshotVersion(p, s, "original");
    expect(v1.state.f1.pieces?.pieces.length).toBe(1);
    expect(v1.state.f1.kv.lineThickness).toBe("3");

    // Change the live state, then restore.
    s.setItem("pieces:dress.pdf", serializeDoc(emptyDoc("dress.pdf")));
    s.setItem("lineThickness:dress.pdf", "9");
    s.removeItem("stitchSettings:dress.pdf");
    const withV = { ...p, versions: [v1] };
    const restored = restoreVersion(withV, v1.id, s, "before restore");
    expect(readFileState(s, "dress.pdf").pieces?.pieces.length).toBe(1);
    expect(s.getItem("lineThickness:dress.pdf")).toBe("3");
    expect(restored.versions.length).toBe(2);
    expect(restored.versions[1].name).toBe("before restore");
    expect(restored.versions[1].state.f1.pieces?.pieces.length).toBe(0);
    expect(restored.versions[1].state.f1.kv.lineThickness).toBe("9");
  });

  it("restoring an unknown version changes nothing", () => {
    const { p, s } = withProject();
    expect(restoreVersion(p, "nope", s, "x")).toBe(p);
  });

  it("writeFileState removes keys that the version did not have", () => {
    const s = new MemStorage();
    s.setItem("svgDpi:a", "96");
    writeFileState(s, "a", { pieces: null, kv: {} });
    expect(s.getItem("svgDpi:a")).toBeNull();
  });

  it("diffs versions", () => {
    const { p, s } = withProject();
    const a = { ...rect("Front"), id: "p1" };
    const b = { ...rect("Back"), id: "p2" };
    s.setItem(
      "pieces:dress.pdf",
      serializeDoc({ ...emptyDoc("dress.pdf"), pieces: [a, b] }),
    );
    const v1 = snapshotVersion(p, s, "v1");
    const a2 = {
      ...a,
      name: "Front bodice",
      placement: { ...a.placement, rotation: 90 },
    };
    const c = { ...rect("Sleeve"), id: "p3" };
    s.setItem(
      "pieces:dress.pdf",
      serializeDoc({ ...emptyDoc("dress.pdf"), pieces: [a2, c] }),
    );
    const v2 = snapshotVersion(p, s, "v2");
    const d = diffVersions(v1, v2);
    expect(d.added).toEqual(["Sleeve"]);
    expect(d.removed).toEqual(["Back"]);
    expect(d.changed).toEqual([
      { name: "Front bodice", what: ["name", "placement"] },
    ]);
  });
});

describe("library search", () => {
  const mk = (name: string, over: Partial<Project>) => ({
    ...newProject(name),
    ...over,
  });
  const list = [
    mk("Linen dress", {
      designer: "Closet Core",
      garment: "Dress",
      fabric: "Linen",
      tags: ["summer"],
      updatedAt: 3,
    }),
    mk("Winter coat", {
      designer: "Named",
      garment: "Coat",
      fabric: "Wool",
      updatedAt: 2,
    }),
    mk("Tee", {
      designer: "Closet Core",
      garment: "Top",
      fabric: "Jersey",
      updatedAt: 5,
    }),
  ];
  it("searches text over all fields, newest first", () => {
    expect(
      searchProjects(list, { text: "closet", tags: [] }).map((p) => p.name),
    ).toEqual(["Tee", "Linen dress"]);
    expect(
      searchProjects(list, { text: "wool coat", tags: [] }).map((p) => p.name),
    ).toEqual(["Winter coat"]);
  });
  it("filters by tags, including designer/garment/fabric", () => {
    expect(
      searchProjects(list, { text: "", tags: ["closet core", "Linen"] }).map(
        (p) => p.name,
      ),
    ).toEqual(["Linen dress"]);
    expect(libraryTags(list)).toContain("Jersey");
    expect(parseTagInput("a, b ; A\nc")).toEqual(["a", "b", "c"]);
  });
  it("finds notes", () => {
    const withNote = addNote(
      list[2],
      { kind: "project" },
      "shorten sleeve 1 cm",
    );
    expect(
      searchProjects([withNote], { text: "sleeve", tags: [] }).length,
    ).toBe(1);
    expect(notesForPiece(withNote, "x")).toEqual([]);
  });
});

describe("export / import", () => {
  it("round-trips with fresh ids and unique file names", () => {
    const { p, s } = withProject();
    const withBits = addNote(
      { ...p, thumbnailBlobId: "th" },
      { kind: "project" },
      "n",
      ["ph"],
    );
    s.setItem(
      "pieces:dress.pdf",
      serializeDoc({ ...emptyDoc("dress.pdf"), pieces: [rect("Front")] }),
    );
    const live = { f1: readFileState(s, "dress.pdf") };
    const blobs = Object.fromEntries(
      projectBlobIds(withBits).map((id) => [
        id,
        { name: id, mime: "x", base64: "QQ==" },
      ]),
    );
    expect(Object.keys(blobs).sort()).toEqual(["b1", "ph", "th"]);
    const text = JSON.stringify(buildExport(withBits, blobs, live));
    const parsed = parseExport(text);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const prep = prepareImport(parsed.data, ["dress.pdf"]);
    expect(prep.project.id).not.toBe(withBits.id);
    expect(prep.project.files[0].name).toBe("dress (2).pdf");
    expect(prep.project.files[0].blobId).not.toBe("b1");
    expect(Object.keys(prep.blobs).sort()).toEqual(
      projectBlobIds(prep.project).sort(),
    );
    expect(prep.live.f1.pieces?.fileName).toBe("dress (2).pdf");
    expect(prep.live.f1.pieces?.pieces.length).toBe(1);
  });
  it("reports bad input", () => {
    expect(parseExport("nope")).toEqual({ ok: false, reason: "json" });
    expect(parseExport('{"format":"x"}')).toEqual({
      ok: false,
      reason: "format",
    });
    expect(
      parseExport('{"format":"pattern-projector-project","project":{}}'),
    ).toEqual({ ok: false, reason: "project" });
  });
});

describe("bundles", () => {
  const front = { ...rect("Front bodice"), id: "a" };
  const sleeve = { ...rect("Sleeve"), id: "b" };
  const facing = { ...rect("Neck facing"), id: "c" };
  it("suggests bundles by garment unit and tracks unassigned items", () => {
    const bundles = suggestBundles([front, sleeve, facing]);
    expect(bundles.map((b) => b.name).sort()).toEqual(
      ["Bodice", "Collar and facings", "Sleeves"].sort(),
    );
    expect(unassignedItems(bundles, [front, sleeve, facing])).toEqual([]);
    const extra = { ...rect("Mystery"), id: "d" };
    expect(unassignedItems(bundles, [front, extra]).length).toBe(1);
  });
  it("moves an item between bundles and checks it off", () => {
    let bundles = suggestBundles([front, sleeve]);
    const key = itemKey("a", front.cuts[0].id);
    const sleeves = bundles.find((b) => b.name === "Sleeves")!;
    bundles = addToBundle(bundles, sleeves.id, key);
    expect(bundles.filter((b) => b.items.includes(key)).length).toBe(1);
    bundles = toggleChecked(bundles, sleeves.id, key);
    const entries = bundleEntries(bundles.find((b) => b.id === sleeves.id)!, [
      front,
      sleeve,
    ]);
    expect(entries.find((e) => e.key === key)?.checked).toBe(true);
    expect(entries[0].complete).toBe(false);
  });
  it("ignores re-cut copies", () => {
    const rc = makeRecutCopy(front, "Front (re-cut)");
    expect(suggestBundles([rc])).toEqual([]);
  });
});

describe("session summary", () => {
  it("separates this session from earlier cuts and lists what is left", () => {
    const base = rect("Back");
    const two = setQuantity(base, base.cuts[0].id, 3);
    let p = markNextCut(two, null, 100); // earlier session
    p = markNextCut(p, null, 5000); // this session
    const other = rect("Facing", {
      cuts: [newCutRequirement({ material: Material.Interfacing })],
    });
    const note = addNote(
      newProject("x"),
      { kind: "piece", pieceId: other.id, pieceName: "Facing" },
      "interface first",
      [],
      10,
    ).notes[0];
    const s = sessionSummary([p, other], [note], 1000);
    expect(s.cut).toBe(2);
    expect(s.total).toBe(4);
    expect(s.cutThisSession).toBe(1);
    const shell = s.materials.find((m) => m.material === Material.Shell)!;
    expect(shell.remaining[0].left).toBe(1);
    expect(shell.cutThisSession[0].cut).toBe(1);
    expect(s.materials[1].material).toBe(Material.Interfacing);
    expect(s.notes.length).toBe(1);
  });
});

describe("piece references", () => {
  const pieces = [
    { ...rect("Front"), id: "f", number: "1" },
    { ...rect("Front facing"), id: "ff", number: "7" },
  ];
  it("prefers the longest name and respects word boundaries", () => {
    const segs = splitReferences(
      "Sew front facing to Front. Frontier piece 7 and #1.",
      pieces,
    );
    const hits = segs.filter((s) => s.pieceId).map((s) => [s.text, s.pieceId]);
    expect(hits).toEqual([
      ["front facing", "ff"],
      ["Front", "f"],
      ["piece 7", "ff"],
      ["#1", "f"],
    ]);
  });
  it("escapes html in highlighted text", () => {
    const html = highlightHtml("<b> Front", pieces);
    expect(html).toContain("&lt;b&gt;");
    expect(html).toContain('data-piece="f"');
  });
});

describe("warnings", () => {
  const ctx = {
    global: IDENTITY,
    patternScale: 1,
    grainAxis: 0,
    layers: "single" as const,
    activeMaterial: null,
  };
  const pair = (over: Partial<Piece> = {}) => {
    const p = rect("Sleeve", over);
    return {
      ...p,
      cuts: [newCutRequirement({ quantity: 2, mirrorRule: MirrorRule.Pair })],
    };
  };
  it("warns when the second copy of a pair is not mirrored (single layer)", () => {
    const p = markNextCut(pair(), null, 1);
    const w = pieceWarnings(p, ctx).filter((x) => x.code === "unmirrored");
    expect(w.length).toBe(1);
    expect(w[0].params).toEqual({ copy: 2, quantity: 2, need: "mirrored" });
    const flipped = { ...p, placement: { ...p.placement, mirrored: true } };
    expect(
      pieceWarnings(flipped, ctx).some((x) => x.code === "unmirrored"),
    ).toBe(false);
  });
  it("does not warn for double layer or fold pieces", () => {
    const p = markNextCut(pair(), null, 1);
    expect(
      pieceWarnings(p, { ...ctx, layers: "double" }).some(
        (x) => x.code === "unmirrored",
      ),
    ).toBe(false);
    expect(
      pieceWarnings({ ...p, onFold: true }, ctx).some(
        (x) => x.code === "unmirrored",
      ),
    ).toBe(false);
  });
  it("warns about grain more than 2 degrees off, not 1", () => {
    const p = rect("Back", {
      grainline: [
        { x: 0, y: -30 },
        { x: 0, y: 30 },
      ],
    });
    // vertical grainline on a horizontal axis: 90 deg off
    expect(pieceWarnings(p, ctx).map((w) => w.code)).toContain("grain");
    const aligned = pieceWarnings(p, { ...ctx, grainAxis: 90 });
    expect(aligned.length).toBe(0);
    const g1 = { ...p, placement: { ...p.placement, rotation: 1 } };
    expect(pieceWarnings(g1, { ...ctx, grainAxis: 90 }).length).toBe(0);
    const g3 = { ...p, placement: { ...p.placement, rotation: 3 } };
    const w = pieceWarnings(g3, { ...ctx, grainAxis: 90 });
    expect(w[0].code).toBe("grain");
    expect(w[0].params.degrees).toBeCloseTo(3, 0);
  });
  it("warns when a one-way nap points the wrong way, instead of a grain warning", () => {
    const p = rect("Back", {
      nap: Nap.OneWay,
      grainline: [
        { x: 0, y: -30 },
        { x: 0, y: 30 },
      ],
    });
    const c = { ...ctx, grainAxis: 90 as const };
    const down = pieceWarnings(p, c);
    const up = pieceWarnings(
      { ...p, placement: { ...p.placement, rotation: 180 } },
      c,
    );
    expect([down.length, up.length].sort()).toEqual([0, 1]);
    const bad = down.length ? down : up;
    expect(bad[0].code).toBe("nap");
  });
  it("respects dismissals", () => {
    const p = rect("Back", {
      grainline: [
        { x: 0, y: -30 },
        { x: 0, y: 30 },
      ],
    });
    const d = dismiss({}, p.id, "grain");
    expect(pieceWarnings(p, ctx, d[p.id]).length).toBe(0);
  });
});

describe("chalk labels", () => {
  it("builds short text with side and copy counter", () => {
    const base = rect("Back");
    const p = {
      ...base,
      cuts: [newCutRequirement({ quantity: 2, mirrorRule: MirrorRule.Pair })],
    };
    expect(chalkText(p, { firstIsLeft: true }, null)).toBe("BACK L 1/2");
    const after = markNextCut(p, null, 1);
    expect(chalkText(after, { firstIsLeft: true }, null)).toBe("BACK R 2/2");
    expect(chalkText(after, { firstIsLeft: false }, null)).toBe("BACK L 2/2");
    expect(chalkText(p, { firstIsLeft: true }, null, " MY TEXT ")).toBe(
      "MY TEXT",
    );
    expect(chalkText(rect("Waistband"), { firstIsLeft: true }, null)).toBe(
      "WAISTBAND",
    );
  });
  it("picks grain arrows relative to the text", () => {
    expect(grainGlyph(-90, true)).toBe("↑");
    expect(grainGlyph(90, true)).toBe("↓");
    expect(grainGlyph(0, true)).toBe("→");
    expect(grainGlyph(180, true)).toBe("←");
    expect(grainGlyph(-90, false)).toBe("↕");
    expect(grainGlyph(0, false)).toBe("↔");
  });
  it("places the text inside the longest edge, upright", () => {
    const p = rect("A"); // 144 x 72 pt, centred on its placement
    const edges = edgesByLength(p.outline);
    expect(edges[0].length).toBeCloseTo(144);
    const pl = chalkPlacement(p, 1, IDENTITY, 0, 12, 6)!;
    expect(Math.abs(pl.tableAngle)).toBeLessThan(1e-6);
    // Placement of the shape piece in layout px: centre (100pt,100pt)*96/72.
    const cx = (100 * 96) / 72;
    const cy = (100 * 96) / 72;
    const half = (72 / 2) * (96 / 72);
    expect(pl.point.x).toBeCloseTo(cx, 3);
    // Inside the rectangle, near the top or bottom edge.
    expect(Math.abs(pl.point.y - cy)).toBeLessThan(half);
    expect(Math.abs(pl.point.y - cy)).toBeGreaterThan(half - 20);
    // Works with a rotated whole page too: text stays upright on the table.
    const rot = chalkPlacement(p, 1, rotation(90), 0, 12, 6)!;
    expect(Math.abs(rot.tableAngle)).toBeLessThanOrEqual(90);
    const mir = chalkPlacement(p, 1, scaling(-1, 1), 0, 12, 6)!;
    expect(mir.fontPx).toBeGreaterThan(0);
  });
});

describe("labels", () => {
  const opts = {
    perCopy: false,
    qr: true,
    firstIsLeft: true,
    projectName: "Dress",
    linkBase: "https://example.test/en",
    projectId: "pid",
    materialName: (m: Material) => m,
    untitled: "Piece",
  };
  const sleeve = {
    ...rect("Sleeve", { number: "3", size: "12" }),
    id: "s1",
    cuts: [
      newCutRequirement({ quantity: 2, mirrorRule: MirrorRule.Pair }),
      newCutRequirement({ material: Material.Interfacing, quantity: 1 }),
    ],
  };
  it("builds one label per material or per copy", () => {
    const per = buildLabels([sleeve], opts);
    expect(per.length).toBe(2);
    expect(per[0].side).toBe("L+R");
    expect(per[0].title).toBe("3. Sleeve");
    expect(per[0].link).toBe(
      "https://example.test/en/calibrate?project=pid&piece=s1",
    );
    expect(per[1].side).toBe("");
    const copies = buildLabels([sleeve], {
      ...opts,
      perCopy: true,
      linkBase: null,
    });
    expect(copies.map((c) => c.side)).toEqual(["L", "R", ""]);
    expect(copies[0].link).toBeNull();
  });
  it("renders a PDF with the right number of pages", async () => {
    const labels = Array.from({ length: 30 }, (_, i) => ({
      ...buildLabels([sleeve], opts)[0],
      title: `Piece ${i} ↑ é`,
    }));
    const bytes = await buildLabelPdf(labels, SHEET_PRESETS[0], {
      qr: true,
      guides: true,
    });
    expect(String.fromCharCode(...Array.from(bytes.slice(0, 5)))).toBe("%PDF-");
    const { PDFDocument } = await import("@cantoo/pdf-lib");
    const doc = await PDFDocument.load(bytes);
    expect(doc.getPageCount()).toBe(2); // 24 per page
    expect(pdfSafe("A ↑ é 袖")).toBe("A  é ?");
  });
});

describe("re-cut", () => {
  it("makes a flagged single copy", () => {
    const base = rect("Facing", {});
    const p = {
      ...base,
      cuts: [newCutRequirement({ quantity: 4, mirrorRule: MirrorRule.Pair })],
    };
    const c = makeRecutCopy(p, "Facing (re-cut)");
    expect(c.id).not.toBe(p.id);
    expect(c.recutOf).toBe(p.id);
    expect(c.cuts[0].quantity).toBe(1);
  });
  it("checks whether the piece fits the fused block", () => {
    const p = rect("A"); // 144 x 72 pt = 50.8 x 25.4 mm
    const centre = { x: (100 * 96) / 72, y: (100 * 96) / 72 };
    const ok = fitInBlock(p, IDENTITY, 1, {
      widthMm: 60,
      heightMm: 30,
      center: centre,
    });
    expect(ok.fits).toBe(true);
    const tight = fitInBlock(p, IDENTITY, 1, {
      widthMm: 40,
      heightMm: 30,
      center: centre,
    });
    expect(tight.fits).toBe(false);
    expect(tight.overflowMm.left).toBeCloseTo(5.4, 1);
    expect(tight.overflowMm.right).toBeCloseTo(5.4, 1);
    expect(tight.overflowMm.top).toBe(0);
    const corners = blockCornersLayout(
      { widthMm: 50.8, heightMm: 25.4, center: centre },
      IDENTITY,
    );
    expect(corners[1].x - corners[0].x).toBeCloseTo(192, 1);
  });
});
