import { describe, expect, it } from "@jest/globals";
import {
  getDefaultAccessibilitySettings,
  parseAccessibilitySettings,
} from "@/_lib/accessibility-settings";
import { moveIndex } from "@/_lib/keyboard";

describe("parseAccessibilitySettings", () => {
  it("returns defaults for missing or broken data", () => {
    const d = getDefaultAccessibilitySettings();
    expect(parseAccessibilitySettings(null)).toEqual(d);
    expect(parseAccessibilitySettings("{not json")).toEqual(d);
    expect(parseAccessibilitySettings("42")).toEqual(d);
  });

  it("keeps saved values", () => {
    const s = parseAccessibilitySettings(
      JSON.stringify({
        reduceMotion: true,
        menuAutoHideSeconds: 0,
        largeTargets: true,
        reach: { enabled: true, edge: "top", depthCm: 50, showGuide: false },
      }),
    );
    expect(s).toEqual({
      reduceMotion: true,
      menuAutoHideSeconds: 0,
      largeTargets: true,
      reach: { enabled: true, edge: "top", depthCm: 50, showGuide: false },
    });
  });

  it("rejects a negative auto-hide time", () => {
    expect(
      parseAccessibilitySettings(JSON.stringify({ menuAutoHideSeconds: -3 }))
        .menuAutoHideSeconds,
    ).toBe(8);
  });
});

describe("moveIndex", () => {
  it("wraps around", () => {
    expect(moveIndex(2, "ArrowDown", 3)).toBe(0);
    expect(moveIndex(0, "ArrowUp", 3)).toBe(2);
  });
  it("starts from either end when nothing is focused", () => {
    expect(moveIndex(-1, "ArrowDown", 3)).toBe(0);
    expect(moveIndex(-1, "ArrowUp", 3)).toBe(2);
  });
  it("supports Home and End", () => {
    expect(moveIndex(1, "Home", 3)).toBe(0);
    expect(moveIndex(1, "End", 3)).toBe(2);
  });
  it("handles empty lists", () => {
    expect(moveIndex(0, "ArrowDown", 0)).toBe(-1);
  });
});
