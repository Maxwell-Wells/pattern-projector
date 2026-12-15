import { SideMenuType } from "./menu-states";
import {
  cameraToolsVisible,
  getDefaultToolSettings,
  hiddenOverlayOptions,
  isExperimental,
  isRailItemVisible,
  parseToolSettings,
  toolPlacement,
} from "./simple-mode";

const simple = getDefaultToolSettings();
const all = { simpleMode: false, cameraTools: false };

describe("tool settings", () => {
  it("defaults to simple mode with camera tools off", () => {
    expect(simple).toEqual({ simpleMode: true, cameraTools: false });
    expect(parseToolSettings(null)).toEqual(simple);
    expect(parseToolSettings("not json")).toEqual(simple);
    expect(parseToolSettings('{"simpleMode":"no"}')).toEqual(simple);
  });
  it("keeps a saved choice", () => {
    expect(
      parseToolSettings('{"simpleMode":false,"cameraTools":true}'),
    ).toEqual({ simpleMode: false, cameraTools: true });
  });
});

describe("simple mode", () => {
  it("keeps only stitch, layers, my size and scale in the side rail", () => {
    const shown = Object.values(SideMenuType).filter((m) =>
      isRailItemVisible(m, simple),
    );
    expect(shown.sort()).toEqual(
      [
        SideMenuType.layers,
        SideMenuType.scale,
        SideMenuType.sizes,
        SideMenuType.stitch,
      ].sort(),
    );
    expect(
      Object.values(SideMenuType).every((m) => isRailItemVisible(m, all)),
    ).toBe(true);
  });

  it("hides experimental hardware and table-drawing modes", () => {
    for (const tool of [
      "multiProjector",
      "connectRemote",
      "voice",
      "teaching",
    ] as const) {
      expect(toolPlacement(tool, simple)).toBe("hidden");
      expect(toolPlacement(tool, all)).toBe("more");
    }
    expect(isExperimental("multiProjector")).toBe(true);
    expect(isExperimental("voice")).toBe(true);
    expect(isExperimental("connectRemote")).toBe(true);
    expect(isExperimental("displayStyle")).toBe(false);
  });

  it("keeps the everyday tools in More tools", () => {
    for (const tool of [
      "displayStyle",
      "overlayOptions",
      "calibrationTools",
      "units",
      "lineWeight",
      "controls",
      "help",
      "measure",
      "measureTools",
    ] as const) {
      expect(toolPlacement(tool, simple)).toBe("more");
    }
    expect(toolPlacement("showAllTools", simple)).toBe("more");
    expect(toolPlacement("showAllTools", all)).toBe("hidden");
    expect(toolPlacement("measure", all)).toBe("header");
  });

  it("drops the fabric guides and minimap overlays", () => {
    expect(hiddenOverlayOptions(simple)).toEqual(["guides", "minimap"]);
    expect(hiddenOverlayOptions(all)).toEqual([]);
  });

  it("shows camera tools only with all tools and their own opt-in", () => {
    expect(cameraToolsVisible(simple)).toBe(false);
    expect(cameraToolsVisible({ simpleMode: true, cameraTools: true })).toBe(
      false,
    );
    expect(cameraToolsVisible(all)).toBe(false);
    expect(cameraToolsVisible({ simpleMode: false, cameraTools: true })).toBe(
      true,
    );
  });
});
