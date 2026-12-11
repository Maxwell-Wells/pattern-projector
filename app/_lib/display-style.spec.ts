import { describe, expect, test } from "@jest/globals";
import {
  contrastRatio,
  deltaE,
  hexToRgb,
  simulateVision,
  visionTypes,
} from "@/_lib/color";
import {
  applyPreset,
  BUILT_IN_PRESETS,
  buildStyleFilter,
  deletePreset,
  FilterPrimitive,
  getDefaultDisplayStyle,
  HaloMode,
  loadSavedPresets,
  outsideBackground,
  recolorImageData,
  sanitizeDisplayStyle,
  SAVED_PRESETS_KEY,
  savePreset,
  washedBackground,
} from "@/_lib/display-style";
import {
  accentColor,
  fillColor,
  getDefaultDisplaySettings,
  isDarkTheme,
  strokeColor,
  Theme,
  themeFilter,
} from "@/_lib/display-settings";

function flatten(p: FilterPrimitive[]): FilterPrimitive[] {
  return p.flatMap((x) => [x, ...flatten(x.children ?? [])]);
}

describe("sanitizeDisplayStyle", () => {
  test("returns defaults for garbage", () => {
    expect(sanitizeDisplayStyle(null)).toEqual(getDefaultDisplayStyle());
    expect(sanitizeDisplayStyle("x")).toEqual(getDefaultDisplayStyle());
  });
  test("clamps and validates values", () => {
    const s = sanitizeDisplayStyle({
      lineColor: "#ABCDEF",
      backgroundColor: "not a colour",
      lineWidth: 999,
      brightness: 0,
      haloMode: "sparkles",
      accentColor: null,
      uiScale: "1.25",
    });
    expect(s.lineColor).toBe("#abcdef");
    expect(s.backgroundColor).toBe("#000000");
    expect(s.lineWidth).toBe(12);
    expect(s.brightness).toBe(0.2);
    expect(s.haloMode).toBe(HaloMode.None);
    expect(s.accentColor).toBeNull();
    expect(s.uiScale).toBe(1.25);
  });
});

describe("backgrounds", () => {
  test("wash lightens the pattern background, optionally outside too", () => {
    const style = { ...getDefaultDisplayStyle(), backgroundLevel: 0.2 };
    expect(washedBackground(style)).toBe("#333333");
    expect(outsideBackground(style)).toBe("#000000");
    expect(outsideBackground({ ...style, washOutside: true })).toBe("#333333");
  });
});

describe("display settings helpers", () => {
  test("classic themes are unchanged", () => {
    expect(strokeColor(Theme.Light)).toBe("#000");
    expect(strokeColor(Theme.Dark)).toBe("#fff");
    expect(strokeColor(Theme.Green)).toBe("#32CD32");
    expect(themeFilter(Theme.Light)).toBe("none");
    expect(themeFilter(Theme.Dark)).toBe("invert(1)");
    expect(isDarkTheme(Theme.Green)).toBe(true);
    expect(fillColor(Theme.Light)).toBe("#fff");
  });
  test("custom theme uses the style", () => {
    const settings = {
      ...getDefaultDisplaySettings(),
      theme: Theme.Custom,
    };
    settings.style = {
      ...settings.style,
      lineColor: "#ffff00",
      backgroundColor: "#ffffff",
      accentColor: "#56b4e9",
    };
    expect(strokeColor(settings)).toBe("#ffff00");
    expect(fillColor(settings)).toBe("#ffffff");
    expect(isDarkTheme(settings)).toBe(false);
    expect(themeFilter(settings)).toBe("url(#pp-style)");
    expect(themeFilter(settings, true)).toBe("url(#pp-style-plain)");
    expect(accentColor(settings, "red")).toBe("#56b4e9");
    expect(accentColor(getDefaultDisplaySettings(), "red")).toBe("red");
  });
});

describe("buildStyleFilter", () => {
  test("plain style only recolours", () => {
    const p = flatten(buildStyleFilter(getDefaultDisplayStyle()));
    expect(p.some((x) => x.tag === "feMorphology")).toBe(false);
    expect(p[0].tag).toBe("feColorMatrix");
    const floods = p.filter((x) => x.tag === "feFlood");
    expect(floods.map((f) => f.attrs.floodColor)).toEqual([
      "#000000",
      "#ffffff",
    ]);
  });

  test("width, halo, extension and core are added", () => {
    const style = {
      ...getDefaultDisplayStyle(),
      lineWidth: 3,
      showTrueLine: true,
      haloMode: HaloMode.Double,
      extendLines: true,
    };
    const p = flatten(buildStyleFilter(style));
    const radii = p
      .filter((x) => x.tag === "feMorphology")
      .map((x) => `${x.attrs.operator}:${x.attrs.radius}`);
    expect(radii).toContain("dilate:3");
    expect(radii).toContain("erode:16 0");
    expect(radii).toContain("dilate:0 28");
    expect(radii).toContain("dilate:4"); // outer ring of double line
    expect(radii).toContain("dilate:2"); // halo
    const merge = buildStyleFilter(style).slice(-1)[0];
    expect(merge.children!.map((c) => c.attrs.in)).toEqual([
      "bg",
      "outer",
      "halo",
      "extLayer",
      "lineLayer",
      "core",
    ]);
  });

  test("without morphology support only colours are applied", () => {
    const style = {
      ...getDefaultDisplayStyle(),
      lineWidth: 3,
      haloMode: HaloMode.Outline,
      extendLines: true,
    };
    const p = flatten(buildStyleFilter(style, { morphology: false }));
    expect(p.some((x) => x.tag === "feMorphology")).toBe(false);
  });
});

describe("recolorImageData", () => {
  test("maps black ink to line and white paper to background", () => {
    const data = new Uint8ClampedArray([
      0, 0, 0, 255, 255, 255, 255, 255, 128, 128, 128, 255,
    ]);
    recolorImageData(data, "#ffff00", "#000000");
    expect(Array.from(data.slice(0, 4))).toEqual([255, 255, 0, 255]);
    expect(Array.from(data.slice(4, 8))).toEqual([0, 0, 0, 255]);
    expect(data[8]).toBeGreaterThan(120);
    expect(data[8]).toBeLessThan(135);
    expect(data[10]).toBe(0);
  });
});

describe("presets", () => {
  test("built-in presets produce valid styles", () => {
    for (const preset of BUILT_IN_PRESETS) {
      const s = applyPreset(getDefaultDisplayStyle(), preset);
      expect(sanitizeDisplayStyle(s)).toEqual(s);
    }
  });

  test("colour-blind-safe presets stay readable and distinct for every vision type", () => {
    const safe = BUILT_IN_PRESETS.filter((p) => p.colorBlindSafe);
    expect(safe.length).toBeGreaterThanOrEqual(3);
    for (const preset of safe) {
      const s = applyPreset(getDefaultDisplayStyle(), preset);
      const line = hexToRgb(s.lineColor);
      const bg = hexToRgb(washedBackground(s));
      const accent = hexToRgb(s.accentColor!);
      for (const v of visionTypes) {
        const sl = simulateVision(line, v);
        const sb = simulateVision(bg, v);
        const sa = simulateVision(accent, v);
        // Lines: WCAG AAA contrast against the background.
        expect(contrastRatio(sl, sb)).toBeGreaterThanOrEqual(7);
        // Overlays/tools: at least WCAG graphics contrast.
        expect(contrastRatio(sa, sb)).toBeGreaterThanOrEqual(3);
        // Line and accent clearly different colours.
        expect(deltaE(sl, sa)).toBeGreaterThanOrEqual(20);
      }
    }
  });

  test("low-vision preset has thick centred lines, true-line core and large text", () => {
    const lv = BUILT_IN_PRESETS.find((p) => p.id === "lowVision")!;
    const s = applyPreset(getDefaultDisplayStyle(), lv);
    expect(s.lineWidth).toBeGreaterThanOrEqual(5);
    expect(s.showTrueLine).toBe(true);
    expect(s.overlayTextScale).toBeGreaterThanOrEqual(2);
    expect(s.uiScale).toBeGreaterThan(1);
  });

  test("save, replace, delete and load presets", () => {
    const style = getDefaultDisplayStyle();
    let presets = savePreset([], "  Navy wool ", style);
    presets = savePreset(presets, "Navy wool", {
      ...style,
      lineColor: "#ffff00",
    });
    presets = savePreset(presets, "", style);
    expect(presets.length).toBe(1);
    expect(presets[0].style.lineColor).toBe("#ffff00");

    const store: Record<string, string> = {};
    const storage = {
      getItem: (k: string) => store[k] ?? null,
      setItem: (k: string, v: string) => (store[k] = v),
    } as unknown as Storage;
    storage.setItem(SAVED_PRESETS_KEY, JSON.stringify(presets));
    expect(loadSavedPresets(storage)[0].id).toBe("Navy wool");
    storage.setItem(SAVED_PRESETS_KEY, "{bad json");
    expect(loadSavedPresets(storage)).toEqual([]);

    expect(deletePreset(presets, "Navy wool")).toEqual([]);
  });
});
