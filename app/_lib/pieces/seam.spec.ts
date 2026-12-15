import { describe, expect, it } from "@jest/globals";
import { Pt } from "./model";
import { area } from "./geometry";
import {
  PT_PER_MM,
  defaultSeamDefaults,
  defaultEdgeSpec,
  edgeAllowance,
  formatLength,
  newSeamSpec,
  parseSeamDefaults,
  parseSeamDisplaySettings,
  resolveCorners,
  sanitizeSeamSpec,
  seamGeometry,
  seamLineStyles,
  setVertexOffset,
  toggleCorner,
  withCutLine,
  workingOutline,
} from "./seam";
import { createRasterPiece } from "./create";
import { bounds } from "./geometry";
import { sanitizePiece } from "./storage";

const rect: Pt[] = [
  { x: 0, y: 0 },
  { x: 100, y: 0 },
  { x: 100, y: 200 },
  { x: 0, y: 200 },
];
const defaults = { allowance: 10, hemAllowance: 30, chosen: true };

describe("seam spec", () => {
  it("detects corners and makes one edge per corner", () => {
    const s = newSeamSpec(rect);
    expect(s.corners).toEqual(rect);
    expect(s.edges).toHaveLength(4);
    expect(s.enabled).toBe(true);
  });

  it("uses project, piece and edge allowances in that order", () => {
    const s = newSeamSpec(rect);
    expect(edgeAllowance(s.edges[0], s, defaults)).toBe(10);
    const piece = { ...s, allowance: 20 };
    expect(edgeAllowance(s.edges[0], piece, defaults)).toBe(20);
    expect(
      edgeAllowance(defaultEdgeSpec({ allowance: 5 }), piece, defaults),
    ).toBe(5);
    expect(edgeAllowance(defaultEdgeSpec({ kind: "hem" }), s, defaults)).toBe(
      30,
    );
    expect(
      edgeAllowance(
        defaultEdgeSpec({ kind: "fold", allowance: 9 }),
        s,
        defaults,
      ),
    ).toBe(0);
    expect(edgeAllowance(defaultEdgeSpec({ kind: "none" }), s, defaults)).toBe(
      0,
    );
  });

  it("resolves corners after the outline is resubdivided", () => {
    const fine: Pt[] = [
      { x: 0, y: 0 },
      { x: 50, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 200 },
      { x: 0, y: 200 },
    ];
    const s = newSeamSpec(rect);
    s.edges[1] = defaultEdgeSpec({ kind: "hem" });
    const r = resolveCorners(fine, s);
    expect(r.indices).toEqual([0, 2, 3, 4]);
    expect(r.edges[1].kind).toBe("hem");
  });

  it("adds and removes corners, keeping edge settings", () => {
    const outline: Pt[] = [
      { x: 0, y: 0 },
      { x: 50, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 200 },
      { x: 0, y: 200 },
    ];
    let s = newSeamSpec(outline);
    expect(s.corners).toHaveLength(4);
    s.edges[0] = defaultEdgeSpec({ allowance: 7, corner: "blunt" });
    s = toggleCorner(s, outline, 1);
    expect(s.corners).toHaveLength(5);
    expect(s.edges[0].allowance).toBe(7);
    expect(s.edges[0].corner).toBe("auto");
    expect(s.edges[1].allowance).toBe(7);
    expect(s.edges[1].corner).toBe("blunt");
    s = toggleCorner(s, outline, 1);
    expect(s.corners).toHaveLength(4);
    expect(s.edges[0].allowance).toBe(7);
    expect(s.edges[0].corner).toBe("blunt");
  });
});

describe("seam geometry", () => {
  it("adds allowance to a net pattern", () => {
    const g = seamGeometry(rect, newSeamSpec(rect), defaults, 1);
    expect(g.seam).toBe(rect);
    expect(area(g.cut)).toBeCloseTo(120 * 220, 6);
    expect(g.lengths).toEqual([100, 200, 100, 200]);
  });

  it("removes an existing allowance (inset) and adds a new one", () => {
    const s = { ...newSeamSpec(rect), existing: 15, allowance: 0 };
    const g = seamGeometry(rect, s, defaults, 1);
    expect(area(g.seam)).toBeCloseTo(70 * 170, 6);
    expect(area(g.cut)).toBeCloseTo(70 * 170, 6);
    const s2 = { ...s, allowance: 10 };
    expect(area(seamGeometry(rect, s2, defaults, 1).cut)).toBeCloseTo(
      90 * 190,
      6,
    );
  });

  it("removes per-edge existing allowances", () => {
    const s = newSeamSpec(rect, { allowance: 0 });
    s.edges[2] = defaultEdgeSpec({ existing: 40 }); // bottom
    const g = seamGeometry(rect, s, defaults, 1);
    expect(area(g.seam)).toBeCloseTo(100 * 160, 6);
  });

  it("keeps edge settings on the right edges after the seam line moves", () => {
    const s = newSeamSpec(rect, { allowance: 0 });
    s.edges[2] = defaultEdgeSpec({ kind: "hem", existing: 40 }); // bottom
    s.edges[1] = defaultEdgeSpec({ allowance: 5, existing: 10 }); // right
    const g = seamGeometry(rect, s, defaults, 1);
    expect(g.edges[2].kind).toBe("hem");
    // Seam: 90 × 160; cut adds 5 on the right and the 30 hem at the bottom.
    expect(Math.max(...g.cut.map((p) => p.x))).toBeCloseTo(95, 6);
    expect(Math.max(...g.cut.map((p) => p.y))).toBeCloseTo(190, 6);
    expect(Math.min(...g.cut.map((p) => p.y))).toBeCloseTo(0, 6);
    expect(g.lengths[1]).toBeCloseTo(160, 6);
  });

  it("lengthens at the hem along the side seams", () => {
    const skirt: Pt[] = [
      { x: 10, y: 0 },
      { x: 30, y: 0 },
      { x: 40, y: 100 },
      { x: 0, y: 100 },
    ];
    const s = newSeamSpec(skirt, { allowance: 0 });
    s.edges[2] = defaultEdgeSpec({ kind: "hem", allowance: 0, adjust: 20 });
    const g = seamGeometry(skirt, s, defaults, 1);
    // The side seams continue their flare: at y = 120 the width is 44.
    const ys = g.seam.map((p) => p.y);
    expect(Math.max(...ys)).toBeCloseTo(120, 6);
    const bottom = g.seam.filter((p) => Math.abs(p.y - 120) < 1e-6);
    const xs = bottom.map((p) => p.x).sort((a, b) => a - b);
    expect(xs[0]).toBeCloseTo(-2, 6);
    expect(xs[1]).toBeCloseTo(42, 6);
  });

  it("divides by the pattern scale so allowances stay true size", () => {
    const g = seamGeometry(rect, newSeamSpec(rect), defaults, 2);
    // Piece-local allowance is 5, i.e. 10 true pt at scale 2.
    expect(area(g.cut)).toBeCloseTo(110 * 210, 6);
    expect(g.lengths[0]).toBeCloseTo(200, 6);
  });

  it("applies truing offsets non-destructively", () => {
    let s = newSeamSpec(rect, { allowance: 0 });
    s = setVertexOffset(s, rect, 1, { x: 5, y: 0 });
    const w = workingOutline(rect, s);
    expect(w[1]).toEqual({ x: 105, y: 0 });
    expect(rect[1]).toEqual({ x: 100, y: 0 });
    s = setVertexOffset(s, rect, 1, { x: 0, y: 0 });
    expect(s.vertexOffsets).toHaveLength(0);
  });

  it("reports darts whose cap can't be shaped", () => {
    const s = newSeamSpec(rect, {
      darts: [
        {
          id: "d",
          legA: { x: 40, y: 0 },
          apex: { x: 50, y: 60 },
          legB: { x: 60, y: 0 },
          pressToward: "A",
        },
        {
          id: "bad",
          legA: { x: 40, y: 0 },
          apex: { x: 50, y: 60 },
          legB: { x: 40, y: 0 },
          pressToward: "A",
        },
      ],
    });
    const g = seamGeometry(rect, s, defaults, 1);
    expect(g.dartIssues).toEqual(["bad"]);
    expect(Math.min(...g.cut.map((p) => p.y))).toBeLessThan(-10);
  });

  it("hem edges fold back on auto corners", () => {
    const skirt: Pt[] = [
      { x: 10, y: 0 },
      { x: 30, y: 0 },
      { x: 40, y: 100 },
      { x: 0, y: 100 },
    ];
    const s = newSeamSpec(skirt);
    s.edges[2] = defaultEdgeSpec({ kind: "hem" });
    const g = seamGeometry(skirt, s, defaults, 1);
    // hem 30: x at y = 130 equals the side cut line's x at y = 70.
    const k = Math.sqrt(1.01) * 10;
    expect(
      g.cut.some(
        (p) => Math.abs(p.y - 130) < 1e-6 && Math.abs(p.x - (37 + k)) < 1e-6,
      ),
    ).toBe(true);
  });
});

describe("persistence", () => {
  it("sanitizes a seam spec", () => {
    const s = sanitizeSeamSpec({
      corners: [
        { x: 0, y: 0 },
        { x: 1, y: "no" },
        { x: 2, y: 2 },
      ],
      edges: [{ kind: "hem", allowance: -3, corner: "foldA" }, { kind: "x" }],
      existing: "a",
      darts: [{ legA: { x: 0, y: 0 } }],
    })!;
    expect(s.corners).toHaveLength(2);
    expect(s.edges[0]).toEqual(
      defaultEdgeSpec({ kind: "hem", corner: "foldA" }),
    );
    expect(s.edges[1].kind).toBe("seam");
    expect(s.existing).toBe(0);
    expect(s.darts).toEqual([]);
    expect(sanitizeSeamSpec(null)).toBeUndefined();
  });

  it("keeps seam, derived and marks through sanitizePiece", () => {
    const p = sanitizePiece({
      id: "a",
      outline: rect,
      source: { kind: "vector", origin: "lining" },
      seam: newSeamSpec(rect),
      derived: {
        sourceId: "b",
        kind: "lining",
        params: { shorten: 20, facingEdges: [0, 1], bad: { x: 1 } },
        sourceSig: "x",
      },
      designMarks: [
        { id: "m", kind: "roll", pts: [rect[0], rect[1]], padStitch: true },
      ],
    })!;
    expect(p.source).toEqual({ kind: "vector", origin: "lining" });
    expect(p.seam?.edges).toHaveLength(4);
    expect(p.derived?.params).toEqual({ shorten: 20, facingEdges: [0, 1] });
    expect(p.designMarks?.[0].padStitch).toBe(true);
    const plain = sanitizePiece({ id: "c", outline: rect })!;
    expect("seam" in plain).toBe(false);
  });

  it("parses defaults and display settings", () => {
    expect(parseSeamDefaults(null)).toEqual(defaultSeamDefaults());
    expect(parseSeamDefaults("{bad")).toEqual(defaultSeamDefaults());
    expect(
      parseSeamDefaults('{"allowance":18,"hemAllowance":-1,"chosen":true}'),
    ).toEqual({
      allowance: 18,
      hemAllowance: defaultSeamDefaults().hemAllowance,
      chosen: true,
    });
    const d = parseSeamDisplaySettings('{"lines":"seam","primary":"seam"}');
    expect(d.lines).toBe("seam");
    expect(d.primary).toBe("seam");
    expect(parseSeamDisplaySettings('{"lines":"x"}').lines).toBe("both");
  });
});

describe("line styles (DISP-04)", () => {
  it("distinguishes cut and seam by dash and width, not colour", () => {
    const s = seamLineStyles({
      lines: "both",
      primary: "cut",
      trimRaster: true,
      edgeLabels: true,
    });
    expect(s.cut!.dash).toBeNull();
    expect(s.seam!.dash).not.toBeNull();
    expect(s.cut!.width).toBeGreaterThan(s.seam!.width);
  });

  it("can make the seam line primary or show one line only", () => {
    const base = { trimRaster: true, edgeLabels: true };
    const s = seamLineStyles({ ...base, lines: "both", primary: "seam" });
    expect(s.seam!.dash).toBeNull();
    expect(s.cut!.dash).not.toBeNull();
    expect(seamLineStyles({ ...base, lines: "cut", primary: "cut" }).seam).toBe(
      null,
    );
    expect(seamLineStyles({ ...base, lines: "seam", primary: "cut" }).cut).toBe(
      null,
    );
  });
});

describe("formatting", () => {
  it("formats metric and imperial allowances", () => {
    expect(formatLength(15 * PT_PER_MM, "cm")).toBe("1.5 cm");
    expect(formatLength(6 * PT_PER_MM, "cm")).toBe("6 mm");
    expect(formatLength(45, "in")).toBe('5/8"');
    expect(formatLength(90, "in")).toBe('1 1/4"');
    expect(formatLength(72, "in")).toBe('1"');
    expect(formatLength(-36, "in")).toBe('−1/2"');
  });
});

describe("withCutLine (layout and export use the cut line)", () => {
  const piece = createRasterPiece({
    outline: rect,
    fileName: "a.pdf",
    method: "lasso",
    layoutSignature: "x",
    pieces: [],
  })!;

  it("returns the piece unchanged without seam geometry", () => {
    expect(withCutLine(piece, null)).toBe(piece);
    expect(withCutLine(piece, undefined)).toBe(piece);
  });

  it("uses the cut line as outline and keeps the printed outline as clip", () => {
    const g = seamGeometry(rect, newSeamSpec(rect), defaults);
    const cut = withCutLine(piece, g);
    const b = bounds(cut.outline);
    expect(b.width).toBeCloseTo(100 + 2 * 10, 6);
    expect(b.height).toBeCloseTo(200 + 2 * 10, 6);
    expect(cut.source.kind === "raster" && cut.source.clip).toEqual(rect);
    // Everything else is the same piece.
    expect(cut.id).toBe(piece.id);
    expect(cut.anchor).toEqual(piece.anchor);
    expect(piece.outline).toEqual(rect);
  });
});
