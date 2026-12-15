import {
  CONTROL_ACTIONS,
  PRESET_IDS,
  PX_PER_MM,
  addBinding,
  composeBindings,
  estimateScreenPxPerMm,
  findActionForToken,
  formatToken,
  gamepadTokens,
  getBlockReason,
  getDefaultBindings,
  getDefaultControlsConfig,
  getDefaultControlsSettings,
  getPreset,
  isGamepadToken,
  isRepeatDue,
  keyTokenFromEvent,
  keyTokensFromEvent,
  newlyActive,
  nextIndex,
  nudgeStepPx,
  nudgeVector,
  parseControlsConfig,
  previousIndex,
  removeBinding,
  resolveAction,
  settingsAfterBinding,
  statusFontPx,
  unlockDecision,
  ControlContext,
} from "@/_lib/table-controls";
import { CM, IN } from "@/_lib/unit";

const projecting: ControlContext = {
  calibrating: false,
  fileOpen: true,
  locked: false,
  zoomedOut: false,
  magnifying: false,
};

describe("keyTokensFromEvent", () => {
  it("lower-cases single characters", () => {
    expect(keyTokensFromEvent({ key: "H" })).toEqual(["Key:h"]);
    // Shift+letter is a separate shortcut from the plain letter.
    expect(keyTokensFromEvent({ key: "H", shiftKey: true })).toEqual([
      "Key:Shift+h",
    ]);
    expect(keyTokensFromEvent({ key: "." })).toEqual(["Key:."]);
  });

  it("keeps named keys and adds Shift prefix", () => {
    expect(keyTokensFromEvent({ key: "PageDown" })).toEqual(["Key:PageDown"]);
    expect(keyTokensFromEvent({ key: "ArrowUp", shiftKey: true })).toEqual([
      "Key:Shift+ArrowUp",
    ]);
    expect(keyTokensFromEvent({ key: " " })).toEqual(["Key:Space"]);
  });

  it("prefers numpad codes so NumLock state does not matter", () => {
    expect(keyTokensFromEvent({ key: "ArrowUp", code: "Numpad8" })).toEqual([
      "Code:Numpad8",
      "Key:ArrowUp",
    ]);
    expect(keyTokenFromEvent({ key: "8", code: "Numpad8" })).toBe(
      "Code:Numpad8",
    );
  });

  it("ignores modifier-only presses and ctrl/alt/meta chords", () => {
    expect(keyTokensFromEvent({ key: "Shift" })).toEqual([]);
    expect(keyTokensFromEvent({ key: "c", ctrlKey: true })).toEqual([]);
    expect(keyTokensFromEvent({ key: "v", metaKey: true })).toEqual([]);
    expect(keyTokensFromEvent({ key: "r", altKey: true })).toEqual([]);
    expect(keyTokenFromEvent({ key: "Control" })).toBeNull();
  });
});

describe("gamepad tokens", () => {
  it("reports pressed buttons and deflected axes", () => {
    expect(gamepadTokens([true, false, true], [0.9, -0.7, 0.2])).toEqual([
      "Pad:0",
      "Pad:2",
      "Axis:0+",
      "Axis:1-",
    ]);
  });

  it("detects newly active tokens", () => {
    expect(newlyActive(new Set(["Pad:0"]), ["Pad:0", "Pad:5"])).toEqual([
      "Pad:5",
    ]);
  });

  it("repeats after the delay at the interval", () => {
    expect(isRepeatDue(0, 0, 100)).toBe(false);
    expect(isRepeatDue(0, 0, 400)).toBe(true);
    expect(isRepeatDue(0, 400, 450)).toBe(false);
    expect(isRepeatDue(0, 400, 520)).toBe(true);
  });
});

describe("default bindings", () => {
  const b = getDefaultBindings();
  it("keeps the existing letter shortcuts", () => {
    expect(resolveAction(b, ["Key:h"])?.action).toBe("view.flipHorizontal");
    expect(resolveAction(b, ["Key:v"])?.action).toBe("view.flipVertical");
    expect(resolveAction(b, ["Key:r"])?.action).toBe("view.rotate90");
    expect(resolveAction(b, ["Key:c"])?.action).toBe("view.recenter");
    expect(resolveAction(b, ["Key:l"])?.action).toBe("line.toggleTool");
    expect(resolveAction(b, ["Key:m"])?.action).toBe("view.magnify");
    expect(resolveAction(b, ["Key:z"])?.action).toBe("view.zoomOut");
  });

  it("supports presenter clickers", () => {
    expect(resolveAction(b, ["Key:PageDown"])?.action).toBe("line.next");
    expect(resolveAction(b, ["Key:PageUp"])?.action).toBe("line.previous");
    expect(resolveAction(b, ["Key:b"])?.action).toBe("line.markCut");
    expect(resolveAction(b, ["Key:."])?.action).toBe("line.markCut");
    expect(resolveAction(b, ["Key:F5"])?.action).toBe("lock.toggle");
  });

  it("keeps arrows as nudges and supports numpad and gamepad", () => {
    expect(resolveAction(b, ["Key:ArrowLeft"])?.action).toBe("nudge.left");
    expect(resolveAction(b, ["Key:Shift+ArrowLeft"])?.action).toBe(
      "nudgeLarge.left",
    );
    expect(
      resolveAction(b, keyTokensFromEvent({ key: "ArrowUp", code: "Numpad8" }))
        ?.action,
    ).toBe("nudge.up");
    expect(resolveAction(b, ["Pad:5"])?.action).toBe("line.next");
    expect(resolveAction(b, ["Axis:0-"])?.action).toBe("nudge.left");
  });

  it("returns null for unbound tokens", () => {
    expect(resolveAction(b, ["Key:q"])).toBeNull();
  });
});

describe("presets", () => {
  it.each(PRESET_IDS)("%s never binds a token twice", (id) => {
    const preset = getPreset(id);
    const seen = new Set<string>();
    for (const action of CONTROL_ACTIONS) {
      for (const token of preset[action]) {
        expect(seen.has(token)).toBe(false);
        seen.add(token);
      }
    }
  });

  it("foot pedal presets use arrows for previous/next", () => {
    const p2 = getPreset("pedal2");
    expect(findActionForToken(p2, "Key:ArrowRight")).toBe("line.next");
    expect(findActionForToken(p2, "Key:ArrowLeft")).toBe("line.previous");
    expect(findActionForToken(p2, "Key:Shift+ArrowLeft")).toBe("nudge.left");
    const p3 = getPreset("pedal3");
    expect(findActionForToken(p3, "Key:ArrowDown")).toBe("line.markCut");
  });

  it("presenter preset handles arrow-sending clickers and Esc", () => {
    const p = getPreset("presenter");
    expect(findActionForToken(p, "Key:ArrowRight")).toBe("line.next");
    expect(findActionForToken(p, "Key:Escape")).toBe("lock.toggle");
  });

  it("gamepad and numpad presets", () => {
    expect(findActionForToken(getPreset("gamepad"), "Pad:9")).toBe(
      "lock.toggle",
    );
    expect(findActionForToken(getPreset("numpad"), "Code:Numpad0")).toBe(
      "lock.toggle",
    );
  });
});

describe("addBinding / removeBinding", () => {
  it("moves a token from another action", () => {
    const b = getDefaultBindings();
    const { bindings, movedFrom } = addBinding(b, "status.toggle", "Key:h");
    expect(movedFrom).toBe("view.flipHorizontal");
    expect(findActionForToken(bindings, "Key:h")).toBe("status.toggle");
    expect(bindings["view.flipHorizontal"]).not.toContain("Key:h");
    // original is untouched
    expect(findActionForToken(b, "Key:h")).toBe("view.flipHorizontal");
  });

  it("is a no-op when already bound to the same action", () => {
    const b = getDefaultBindings();
    const r = addBinding(b, "view.flipHorizontal", "Key:h");
    expect(r.bindings).toBe(b);
    expect(r.movedFrom).toBeNull();
  });

  it("removes a token", () => {
    const b = removeBinding(getDefaultBindings(), "lock.toggle", "Key:k");
    expect(findActionForToken(b, "Key:k")).toBeNull();
  });

  it("composeBindings lets later fragments win", () => {
    const b = composeBindings(
      { "nudge.left": ["Key:ArrowLeft"] },
      { "line.previous": ["Key:ArrowLeft"] },
    );
    expect(b["nudge.left"]).toEqual([]);
    expect(b["line.previous"]).toEqual(["Key:ArrowLeft"]);
  });
});

describe("parseControlsConfig", () => {
  it("returns defaults for missing or corrupt data", () => {
    expect(parseControlsConfig(null)).toEqual(getDefaultControlsConfig());
    expect(parseControlsConfig("{nope")).toEqual(getDefaultControlsConfig());
    expect(parseControlsConfig("42")).toEqual(getDefaultControlsConfig());
  });

  it("round-trips a config", () => {
    const c = getDefaultControlsConfig();
    c.settings.statusStrip.edge = "left";
    c.settings.nudgeAmount = 2;
    c.bindings = addBinding(c.bindings, "status.toggle", "Pad:16").bindings;
    c.profile = "custom";
    expect(parseControlsConfig(JSON.stringify(c))).toEqual(c);
  });

  it("keeps cleared actions cleared and fills in new actions", () => {
    const c = getDefaultControlsConfig() as any;
    c.bindings["lock.toggle"] = [];
    delete c.bindings["status.toggle"];
    const parsed = parseControlsConfig(JSON.stringify(c));
    expect(parsed.bindings["lock.toggle"]).toEqual([]);
    expect(parsed.bindings["status.toggle"]).toEqual(["Key:s"]);
  });

  it("drops invalid tokens, duplicate tokens and bad settings", () => {
    const parsed = parseControlsConfig(
      JSON.stringify({
        bindings: {
          "line.previous": ["Key:PageDown", 5, "garbage"],
          "line.next": ["Key:PageDown"],
        },
        settings: {
          nudgeAmount: -3,
          nudgeUnit: "furlong",
          lockAllowed: ["line.next", "bogus"],
          statusStrip: { edge: "middle", capHeightMm: 1e9, enabled: true },
        },
        profile: "weird",
      }),
    );
    // The first action in registry order keeps a duplicated token.
    expect(parsed.bindings["line.previous"]).toEqual(["Key:PageDown"]);
    expect(parsed.bindings["line.next"]).toEqual([]);
    const d = getDefaultControlsSettings();
    expect(parsed.settings.nudgeAmount).toBe(d.nudgeAmount);
    expect(parsed.settings.nudgeUnit).toBe("auto");
    expect(parsed.settings.lockAllowed).toEqual(["line.next"]);
    expect(parsed.settings.statusStrip).toEqual({
      enabled: true,
      edge: "bottom",
      capHeightMm: 25,
    });
    expect(parsed.profile).toBe("custom");
  });
});

describe("getBlockReason", () => {
  const s = getDefaultControlsSettings();

  it("allows actions while projecting", () => {
    expect(getBlockReason("view.rotate90", projecting, s)).toBeNull();
  });

  it("leaves projection actions alone while calibrating or with no file", () => {
    const cal = { ...projecting, calibrating: true };
    expect(getBlockReason("nudge.up", cal, s)).toBe("scope");
    expect(getBlockReason("display.invertTheme", cal, s)).toBeNull();
    expect(
      getBlockReason("line.next", { ...projecting, fileOpen: false }, s),
    ).toBe("scope");
  });

  it("blocks moving actions while locked unless allowed", () => {
    const locked = { ...projecting, locked: true };
    expect(getBlockReason("view.rotate90", locked, s)).toBe("locked");
    expect(getBlockReason("nudge.left", locked, s)).toBe("locked");
    expect(getBlockReason("line.next", locked, s)).toBeNull();
    expect(getBlockReason("lock.toggle", locked, s)).toBeNull();
    expect(
      getBlockReason("nudge.left", locked, {
        ...s,
        allowNudgeWhileLocked: true,
      }),
    ).toBeNull();
    expect(
      getBlockReason("lock.toggle", locked, { ...s, lockAllowed: [] }),
    ).toBeNull();
    expect(getBlockReason("line.next", locked, { ...s, lockAllowed: [] })).toBe(
      "locked",
    );
  });

  it("blocks moves while zoomed out or magnifying", () => {
    const z = { ...projecting, zoomedOut: true };
    expect(getBlockReason("view.flipVertical", z, s)).toBe("view");
    expect(getBlockReason("view.magnify", z, s)).toBe("view");
    expect(getBlockReason("view.zoomOut", z, s)).toBeNull();
    const m = { ...projecting, magnifying: true };
    expect(getBlockReason("view.zoomOut", m, s)).toBe("view");
    expect(getBlockReason("view.magnify", m, s)).toBeNull();
  });
});

describe("unlockDecision", () => {
  it("requires a second press within the window", () => {
    expect(unlockDecision(null, 1000, true)).toBe("arm");
    expect(unlockDecision(1000, 2000, true)).toBe("unlock");
    expect(unlockDecision(1000, 5000, true)).toBe("arm");
    expect(unlockDecision(null, 1000, false)).toBe("unlock");
  });
});

describe("nudges", () => {
  it("converts mm and sixteenths to CSS px", () => {
    expect(nudgeStepPx(1, "mm", IN)).toBeCloseTo(PX_PER_MM);
    expect(nudgeStepPx(1, "sixteenth", CM)).toBeCloseTo(6);
    expect(nudgeStepPx(1, "auto", CM)).toBeCloseTo(PX_PER_MM);
    expect(nudgeStepPx(2, "auto", IN)).toBeCloseTo(12);
  });

  it("maps directions with y down", () => {
    expect(nudgeVector("nudge.up", 5)).toEqual({ x: 0, y: -5 });
    expect(nudgeVector("nudgeLarge.down", 5)).toEqual({ x: 0, y: 5 });
    expect(nudgeVector("nudge.left", 5)).toEqual({ x: -5, y: 0 });
    expect(nudgeVector("nudge.right", 5)).toEqual({ x: 5, y: 0 });
  });
});

describe("status strip sizing", () => {
  it("estimates screen px per mm from calibration corners", () => {
    // 24 x 16 in grid drawn as 2400 x 1600 px => 100 px/in
    const pts = [
      { x: 0, y: 0 },
      { x: 2400, y: 0 },
      { x: 2400, y: 1600 },
      { x: 0, y: 1600 },
    ];
    expect(estimateScreenPxPerMm(pts, 24, 16, IN)).toBeCloseTo(100 / 25.4);
    expect(estimateScreenPxPerMm(pts, 240, 160, CM)).toBeCloseTo(1);
    expect(estimateScreenPxPerMm([], 24, 16, IN)).toBeCloseTo(PX_PER_MM);
  });

  it("computes and clamps a font size", () => {
    expect(statusFontPx(25, 2)).toBe(Math.round(50 / 0.7));
    expect(statusFontPx(1, 0.1)).toBe(12);
    expect(statusFontPx(200, 100)).toBe(400);
  });
});

describe("line navigation", () => {
  it("wraps around", () => {
    expect(nextIndex(-1, 3)).toBe(0);
    expect(nextIndex(2, 3)).toBe(0);
    expect(nextIndex(0, 3)).toBe(1);
    expect(previousIndex(0, 3)).toBe(2);
    expect(previousIndex(-1, 3)).toBe(2);
    expect(previousIndex(2, 3)).toBe(1);
    expect(nextIndex(0, 0)).toBe(-1);
    expect(previousIndex(0, 0)).toBe(-1);
  });
});

describe("formatToken", () => {
  it("formats tokens for display", () => {
    expect(formatToken("Key:h")).toBe("H");
    expect(formatToken("Key:PageDown")).toBe("Page Down");
    expect(formatToken("Key:Shift+ArrowUp")).toBe("Shift+↑");
    expect(formatToken("Code:Numpad8")).toBe("Numpad 8");
    expect(formatToken("Code:NumpadAdd")).toBe("Numpad +");
    expect(formatToken("Pad:0")).toBe("Gamepad A");
    expect(formatToken("Pad:20")).toBe("Gamepad 20");
    expect(formatToken("Axis:1-")).toBe("Gamepad axis 1-");
  });
});

describe("gamepad is off until asked for (gift safety)", () => {
  it("is off by default and in parsed configs that don't set it", () => {
    expect(getDefaultControlsSettings().gamepadEnabled).toBe(false);
    expect(parseControlsConfig(null).settings.gamepadEnabled).toBe(false);
    expect(parseControlsConfig("{}").settings.gamepadEnabled).toBe(false);
    expect(
      parseControlsConfig('{"settings":{"gamepadEnabled":true}}').settings
        .gamepadEnabled,
    ).toBe(true);
  });

  it("turns on when a gamepad button or axis is bound", () => {
    const off = getDefaultControlsSettings();
    expect(isGamepadToken("Pad:0")).toBe(true);
    expect(isGamepadToken("Axis:1-")).toBe(true);
    expect(isGamepadToken("KeyB")).toBe(false);
    expect(settingsAfterBinding(off, "Pad:5").gamepadEnabled).toBe(true);
    expect(settingsAfterBinding(off, "Axis:0+").gamepadEnabled).toBe(true);
    expect(settingsAfterBinding(off, "KeyB")).toBe(off);
  });

  it("never treats an axis resting off-centre as a new press", () => {
    // Polling starts with whatever is already held as "previous".
    const resting = gamepadTokens([], [-1, 0.02]);
    expect(resting).toEqual(["Axis:0-"]);
    expect(newlyActive(new Set(resting), gamepadTokens([], [-1, 0]))).toEqual(
      [],
    );
  });
});
