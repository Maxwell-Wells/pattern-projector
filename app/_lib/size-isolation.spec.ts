import { describe, expect, it } from "@jest/globals";
import {
  compositeLayerPasses,
  dilate,
  getDefaultSizeIsolation,
  hasStyleRules,
  layerPasses,
  needsLayerPasses,
  sizeIsolationReducer,
  strokeRule,
  themedHighlightColor,
} from "@/_lib/size-isolation";

describe("sizeIsolationReducer", () => {
  const keys = ["a", "b", "c"];

  it("choosing my size ghosts the other shown styles; clearing restores them", () => {
    let s = getDefaultSizeIsolation();
    s = sizeIsolationReducer(s, {
      type: "set-style",
      key: "c",
      visibility: "hide",
    });
    s = sizeIsolationReducer(s, {
      type: "set-my-size",
      mySize: { kind: "style", key: "a" },
      styleKeys: keys,
      layerKeys: [],
    });
    expect(s.styles).toEqual({ a: "show", b: "ghost", c: "hide" });
    expect(strokeRule(s, "a")).toBe("highlight");
    expect(strokeRule(s, "b")).toBe("ghost");
    expect(strokeRule(s, "c")).toBe("hide");
    expect(strokeRule(s, "unknown")).toBe("show");
    expect(hasStyleRules(s)).toBe(true);

    s = sizeIsolationReducer(s, {
      type: "set-my-size",
      mySize: null,
      styleKeys: keys,
      layerKeys: [],
    });
    expect(s.mySize).toBeNull();
    expect(s.styles).toEqual({ a: "show", b: "show", c: "hide" });
  });

  it("ghost level 0 hides ghosted lines", () => {
    let s = sizeIsolationReducer(getDefaultSizeIsolation(), {
      type: "set-style",
      key: "a",
      visibility: "ghost",
    });
    s = sizeIsolationReducer(s, { type: "set-ghost-level", ghostLevel: -1 });
    expect(s.ghostLevel).toBe(0);
    expect(strokeRule(s, "a")).toBe("hide");
  });

  it("toggles styles between shown and hidden", () => {
    let s = getDefaultSizeIsolation();
    s = sizeIsolationReducer(s, { type: "toggle-style", key: "a" });
    expect(s.styles.a).toBe("hide");
    s = sizeIsolationReducer(s, { type: "toggle-style", key: "a" });
    expect(s.styles.a).toBe("show");
    expect(hasStyleRules(s)).toBe(false);
  });

  it("layer my size ghosts the other layers", () => {
    const s = sizeIsolationReducer(getDefaultSizeIsolation(), {
      type: "set-my-size",
      mySize: { kind: "layer", key: "S12" },
      styleKeys: [],
      layerKeys: ["S10", "S12", "Info"],
    });
    const layers = {
      S10: { visible: true },
      S12: { visible: true },
      Info: { visible: true },
      S14: { visible: false },
    };
    expect(s.ghostLayers).toEqual(["S10", "Info"]);
    // The user can bring a common layer back to normal.
    const s2 = sizeIsolationReducer(s, {
      type: "set-layer-ghost",
      key: "Info",
      ghost: false,
    });
    const passes = layerPasses(layers, s2);
    expect(passes).toEqual({ show: ["Info"], ghost: ["S10"], mine: "S12" });
    expect(needsLayerPasses(passes)).toBe(true);
    expect(
      needsLayerPasses(layerPasses(layers, getDefaultSizeIsolation())),
    ).toBe(false);
  });
});

describe("themedHighlightColor", () => {
  it("pre-inverts for inverted themes", () => {
    expect(themedHighlightColor("#e6007e", false)).toBe("#e6007e");
    expect(themedHighlightColor("#e6007e", true)).toBe("#19ff81");
  });
});

describe("compositeLayerPasses", () => {
  const W = [255, 255, 255, 255];
  const K = [0, 0, 0, 255];
  const px = (...p: number[][]) => new Uint8ClampedArray(p.flat());

  it("blends ghost-only pixels and recolours my-size pixels", () => {
    // 3x1 image: common line at 0, ghost layer at 1, my layer at 2.
    const base = px(K, W, W);
    const ghost = px(K, K, W);
    const mine = px(K, W, K);
    compositeLayerPasses(base, 3, 1, ghost, 0.2, mine, [255, 0, 0], 0);
    expect(Array.from(base)).toEqual([
      0, 0, 0, 255, 204, 204, 204, 255, 255, 0, 0, 255,
    ]);
  });

  it("thickens my size by the bold radius", () => {
    const base = px(W, W, W, W, W);
    const mine = px(W, W, K, W, W);
    compositeLayerPasses(base, 5, 1, null, 0, mine, [0, 0, 255], 1);
    const blue = [0, 1, 2, 3, 4].map(
      (i) => base[i * 4 + 2] === 255 && base[i * 4] === 0,
    );
    expect(blue).toEqual([false, true, true, true, false]);
  });

  it("dilates in two dimensions", () => {
    const m = new Float32Array(9);
    m[4] = 1;
    expect(Array.from(dilate(m, 3, 3, 1))).toEqual(Array(9).fill(1));
  });
});
