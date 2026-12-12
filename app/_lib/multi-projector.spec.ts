import {
  BlendCurve,
  addProjector,
  allOverlaps,
  blendMaskAlpha,
  blendWeight,
  convertConfigUnit,
  createMultiProjectorConfig,
  lightToPixel,
  loadMultiProjectorConfig,
  overlapRegion,
  projectorIdFromSearch,
  regionGaps,
  removeProjector,
  renderBlendMask,
  resolveWindowProfile,
  sanitizeConfig,
  saveMultiProjectorConfig,
  scopedKey,
  seamGridPositions,
  shapeWeight,
  suggestNextRegion,
  tableBounds,
  updateRegion,
} from "@/_lib/multi-projector";
import { CM, IN } from "@/_lib/unit";

const A = { x: 0, y: 0, width: 90, height: 60 };
const B = { x: 80, y: 0, width: 90, height: 60 };

function memoryStorage() {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
  };
}

describe("regions", () => {
  test("overlap of A 0-90 and B 80-170 is 10 wide", () => {
    expect(overlapRegion(A, B)).toEqual({ x: 80, y: 0, width: 10, height: 60 });
  });
  test("disjoint regions do not overlap", () => {
    expect(overlapRegion(A, { ...B, x: 95 })).toBeNull();
    expect(overlapRegion(A, { ...B, x: 90 })).toBeNull();
  });
  test("tableBounds covers all", () => {
    expect(tableBounds([A, B])).toEqual({ x: 0, y: 0, width: 170, height: 60 });
  });
  test("suggested next region overlaps the last by 10 cm", () => {
    const cfg = createMultiProjectorConfig(CM, 90, 60);
    const r = suggestNextRegion(cfg.profiles, CM);
    expect(r).toEqual({ x: 80, y: 0, width: 90, height: 60 });
  });
  test("addProjector names and ids", () => {
    const cfg = addProjector(createMultiProjectorConfig(CM, 90, 60));
    expect(cfg.profiles.map((p) => p.name)).toEqual(["A", "B"]);
    expect(cfg.profiles.map((p) => p.id)).toEqual(["p1", "p2"]);
  });
  test("controller can't be removed", () => {
    const cfg = addProjector(createMultiProjectorConfig(CM, 90, 60));
    expect(removeProjector(cfg, "p1").profiles).toHaveLength(2);
    expect(removeProjector(cfg, "p2").profiles).toHaveLength(1);
  });
  test("overlaps and gaps", () => {
    const cfg = addProjector(createMultiProjectorConfig(CM, 90, 60));
    expect(allOverlaps(cfg.profiles)).toHaveLength(1);
    const gapped = updateRegion(cfg, "p2", { x: 95 });
    expect(allOverlaps(gapped.profiles)).toHaveLength(0);
    expect(regionGaps(gapped.profiles)).toEqual([{ a: "p1", b: "p2", gap: 5 }]);
  });
  test("unit conversion keeps physical size", () => {
    const cfg = addProjector(createMultiProjectorConfig(CM, 90, 60));
    const inch = convertConfigUnit(cfg, IN);
    expect(inch.profiles[1].region.x).toBeCloseTo(80 / 2.54, 2);
    const back = convertConfigUnit(inch, CM);
    expect(back.profiles[1].region.x).toBeCloseTo(80, 2);
  });
});

describe("blend math", () => {
  const regions = [A, B];
  test("outside overlap: full light from owner only", () => {
    expect(blendWeight({ x: 40, y: 30 }, regions, 0)).toBeCloseTo(1);
    expect(blendWeight({ x: 40, y: 30 }, regions, 1)).toBe(0);
    expect(blendWeight({ x: 130, y: 30 }, regions, 0)).toBe(0);
    expect(blendWeight({ x: 130, y: 30 }, regions, 1)).toBeCloseTo(1);
  });
  test("weights sum to 1 everywhere in the overlap", () => {
    for (let x = 80.5; x < 90; x += 0.7) {
      for (const y of [1, 20, 59]) {
        const s =
          blendWeight({ x, y }, regions, 0) + blendWeight({ x, y }, regions, 1);
        expect(s).toBeCloseTo(1, 9);
      }
    }
  });
  test("ramps are complementary, monotonic and 0.5 at the midline", () => {
    let prev = 1;
    for (let x = 80.1; x < 90; x += 0.1) {
      const w = blendWeight({ x, y: 30 }, regions, 0);
      expect(w).toBeLessThanOrEqual(prev + 1e-12);
      prev = w;
    }
    expect(blendWeight({ x: 85, y: 30 }, regions, 0)).toBeCloseTo(0.5);
    expect(blendWeight({ x: 85, y: 30 }, regions, 1)).toBeCloseTo(0.5);
  });
  test("each projector goes dark at its own far edge", () => {
    expect(blendWeight({ x: 89.999, y: 30 }, regions, 0)).toBeCloseTo(0, 2);
    expect(blendWeight({ x: 80.001, y: 30 }, regions, 1)).toBeCloseTo(0, 2);
  });
  test("points outside every region belong to the nearest one", () => {
    expect(blendWeight({ x: -5, y: 30 }, regions, 0)).toBe(1);
    expect(blendWeight({ x: 200, y: 30 }, regions, 1)).toBe(1);
    expect(blendWeight({ x: 200, y: 30 }, regions, 0)).toBe(0);
  });
  test("smooth curve keeps complement and midpoint", () => {
    for (const t of [0, 0.2, 0.5, 0.9, 1]) {
      expect(
        shapeWeight(t, BlendCurve.Smooth) +
          shapeWeight(1 - t, BlendCurve.Smooth),
      ).toBeCloseTo(1, 9);
    }
  });
  test("gamma correction: light adds to 1, pixels do not", () => {
    // 2.2 gamma: half the light needs pixel 0.5^(1/2.2)
    const half = lightToPixel(0.5, 2.2);
    expect(half).toBeCloseTo(0.7297, 3);
    expect(Math.pow(half, 2.2)).toBeCloseTo(0.5, 6);
    expect(lightToPixel(0.5, 1)).toBeCloseTo(0.5);
    expect(lightToPixel(0, 2.2)).toBe(0);
    expect(lightToPixel(1, 2.2)).toBe(1);
  });
  test("mask light sums to 1 across projectors with gamma", () => {
    const s = { enabled: true, curve: BlendCurve.Linear, gamma: 2.2 };
    for (const x of [81, 83, 85, 88]) {
      const light = [0, 1]
        .map((i) => 1 - blendMaskAlpha({ x, y: 30 }, regions, i, s))
        .map((px) => Math.pow(px, 2.2))
        .reduce((a, b) => a + b);
      expect(light).toBeCloseTo(1, 6);
    }
  });
  test("renderBlendMask hides the neighbour's area and passes own area", () => {
    const s = { enabled: true, curve: BlendCurve.Linear, gamma: 1 };
    // Screen = table, 1 px per cm, window A shows x 0..90.
    const out = renderBlendMask(90, 4, 1, (p) => p, regions, 0, s);
    expect(out.width).toBe(90);
    expect(out.data[3]).toBe(0); // x=0.5: fully clear
    const at = (x: number) => out.data[(x + 0 * out.width) * 4 + 3];
    expect(at(40)).toBe(0);
    expect(at(89)).toBeGreaterThan(220); // nearly black at the far edge
    expect(at(85)).toBeGreaterThan(100);
    expect(at(85)).toBeLessThan(150);
  });
  test("blend disabled: hard cut at the midline", () => {
    const s = { enabled: false, curve: BlendCurve.Linear, gamma: 2.2 };
    const out = renderBlendMask(90, 2, 1, (p) => p, [A, B], 0, s);
    expect(out.data[84 * 4 + 3]).toBe(0);
    expect(out.data[86 * 4 + 3]).toBe(255);
  });
});

describe("seam grid", () => {
  test("lines align to the table origin across windows", () => {
    const { xs, ys } = seamGridPositions(
      { x: 0, y: 0, width: 170, height: 60 },
      5,
    );
    expect(xs[0]).toBe(0);
    expect(xs).toContain(85);
    expect(xs[xs.length - 1]).toBe(170);
    expect(ys[ys.length - 1]).toBe(60);
  });
});

describe("persistence", () => {
  test("round trip", () => {
    const st = memoryStorage();
    const cfg = addProjector(createMultiProjectorConfig(CM, 90, 60));
    saveMultiProjectorConfig(st, cfg);
    expect(loadMultiProjectorConfig(st)).toEqual({
      ...cfg,
      profiles: cfg.profiles.map((p) => ({ ...p, screen: null })),
    });
  });
  test("garbage is rejected", () => {
    const st = memoryStorage();
    st.setItem("multiProjector", "{nope");
    expect(loadMultiProjectorConfig(st)).toBeNull();
    expect(sanitizeConfig({ profiles: [{ id: "x" }] })).toBeNull();
  });
  test("sanitize clamps gamma and fixes controller", () => {
    const cfg = sanitizeConfig({
      enabled: true,
      unit: CM,
      controllerId: "nope",
      blend: { gamma: 9, curve: "weird" },
      profiles: [{ id: "a", name: "A", region: A }],
    });
    expect(cfg?.controllerId).toBe("a");
    expect(cfg?.blend.gamma).toBe(3);
    expect(cfg?.blend.curve).toBe(BlendCurve.Linear);
  });
  test("window profile resolution and scoped keys", () => {
    const cfg = addProjector(createMultiProjectorConfig(CM, 90, 60));
    expect(resolveWindowProfile(null, "")).toBeNull();
    expect(
      resolveWindowProfile({ ...cfg, enabled: false }, "?projector=p2"),
    ).toBeNull();
    expect(resolveWindowProfile(cfg, "")).toEqual({
      profileId: "p1",
      isController: true,
    });
    expect(resolveWindowProfile(cfg, "?projector=p2")).toEqual({
      profileId: "p2",
      isController: false,
    });
    expect(projectorIdFromSearch("?projector=<x>")).toBeNull();
    expect(scopedKey("points", null)).toBe("points");
    expect(scopedKey("points", { profileId: "p1" })).toBe("points");
    expect(scopedKey("points", { profileId: "p2" })).toBe("points:mp:p2");
  });
});
