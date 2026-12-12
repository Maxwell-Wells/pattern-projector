import {
  LiveCalibration,
  addProfile,
  createStoreFromLive,
  deleteProfile,
  duplicateProfile,
  exportProfiles,
  getActiveProfile,
  importProfiles,
  isProfileVerified,
  markVerified,
  nextMarkLabel,
  parseStore,
  renameProfile,
  sanitizeProfile,
  serializeStore,
  setActiveProfile,
  syncActiveProfile,
  updateReferenceMarks,
  updateThickness,
} from "@/_lib/calibration-profiles";
import { getDefaultDisplaySettings } from "@/_lib/display-settings";
import { getDefaultThicknessSettings } from "@/_lib/calibration-corrections";

function ids() {
  let i = 0;
  return () => `id${++i}`;
}

const live: LiveCalibration = {
  points: [
    { x: 10, y: 10 },
    { x: 100, y: 10 },
    { x: 100, y: 80 },
    { x: 10, y: 80 },
  ],
  width: "24",
  height: "16",
  unitOfMeasure: "IN",
  calibrationContext: null,
  displaySettings: getDefaultDisplaySettings(),
};

describe("calibration profiles", () => {
  it("creates a default store from the live calibration", () => {
    const s = createStoreFromLive(live, 1, "Default", ids());
    expect(s.profiles).toHaveLength(1);
    expect(getActiveProfile(s).name).toBe("Default");
    expect(getActiveProfile(s).points).toEqual(live.points);
    expect(getActiveProfile(s).thickness.enabled).toBe(false);
  });

  it("adds, renames, duplicates and switches with unique names", () => {
    const gen = ids();
    let s = createStoreFromLive(live, 1, "Floor", gen);
    s = addProfile(s, "Floor", live, 2, gen);
    expect(s.profiles[1].name).toBe("Floor (2)");
    s = renameProfile(s, "id2", "  Dining   table – mat ", 3);
    expect(s.profiles[1].name).toBe("Dining table – mat");
    s = renameProfile(s, "id2", "   ", 3);
    expect(s.profiles[1].name).toBe("Dining table – mat");
    s = renameProfile(s, "id2", "floor", 3);
    expect(s.profiles[1].name).toBe("floor (2)");
    s = duplicateProfile(s, "id1", "(copy)", 4, gen);
    expect(s.profiles.map((p) => p.name)).toEqual([
      "Floor",
      "Floor (copy)",
      "floor (2)",
    ]);
    s = setActiveProfile(s, "id3");
    expect(getActiveProfile(s).id).toBe("id3");
    expect(setActiveProfile(s, "nope")).toBe(s);
  });

  it("deletes but never the last profile", () => {
    const gen = ids();
    let s = createStoreFromLive(live, 1, "A", gen);
    expect(deleteProfile(s, "id1")).toBe(s);
    s = addProfile(s, "B", live, 1, gen);
    s = deleteProfile(s, "id1");
    expect(s.profiles.map((p) => p.id)).toEqual(["id2"]);
    expect(s.activeId).toBe("id2");
  });

  it("syncs live state into the active profile only", () => {
    const gen = ids();
    let s = createStoreFromLive(live, 1, "A", gen);
    s = addProfile(s, "B", live, 1, gen);
    expect(syncActiveProfile(s, live, 5)).toBe(s);
    const moved = { ...live, width: "30" };
    s = syncActiveProfile(s, moved, 5);
    expect(s.profiles[0].width).toBe("30");
    expect(s.profiles[0].updatedAt).toBe(5);
    expect(s.profiles[1].width).toBe("24");
  });

  it("tracks verification against the calibration that was verified", () => {
    let s = createStoreFromLive(live, 1, "A", ids());
    expect(isProfileVerified(getActiveProfile(s))).toBe(false);
    s = markVerified(s, "id1", 10);
    expect(isProfileVerified(getActiveProfile(s))).toBe(true);
    expect(getActiveProfile(s).lastVerifiedAt).toBe(10);
    const nudged = {
      ...live,
      points: [{ x: 11, y: 10 }, ...live.points.slice(1)],
    };
    s = syncActiveProfile(s, nudged, 11);
    expect(isProfileVerified(getActiveProfile(s))).toBe(false);
    expect(getActiveProfile(s).lastVerifiedAt).toBe(10);
  });

  it("stores thickness and reference marks per profile", () => {
    const gen = ids();
    let s = createStoreFromLive(live, 1, "A", gen);
    s = addProfile(s, "B", live, 1, gen);
    const th = {
      ...getDefaultThicknessSettings("IN"),
      enabled: true,
      lensHeight: 40,
      materialThickness: 0.5,
    };
    s = updateThickness(s, "id2", th, 2);
    s = updateReferenceMarks(
      s,
      "id2",
      ["A", "B", "C", "D", "E"].map((label) => ({ label, x: 1, y: 1 })),
      2,
    );
    expect(s.profiles[0].thickness.enabled).toBe(false);
    expect(s.profiles[1].thickness).toEqual(th);
    expect(s.profiles[1].referenceMarks).toHaveLength(4);
    expect(nextMarkLabel(s.profiles[1].referenceMarks)).toBeNull();
    expect(nextMarkLabel([{ label: "A", x: 0, y: 0 }])).toBe("B");
  });

  it("round trips through storage", () => {
    const s = createStoreFromLive(live, 1, "A", ids());
    expect(parseStore(serializeStore(s))).toEqual(s);
    expect(parseStore(null)).toBeNull();
    expect(parseStore("not json")).toBeNull();
    expect(parseStore('{"profiles":[]}')).toBeNull();
  });

  it("exports and imports, never trusting imported verification", () => {
    const gen = ids();
    let s = createStoreFromLive(live, 1, "Studio 2 m", gen);
    s = markVerified(s, "id1", 2);
    const json = exportProfiles(s, null, 3);
    expect(JSON.parse(json).format).toBe(
      "pattern-projector-calibration-profiles",
    );
    const r = importProfiles(s, json, 4, gen);
    expect(r.error).toBeNull();
    expect(r.importedIds).toEqual(["id2"]);
    const imported = r.store.profiles[1];
    expect(imported.name).toBe("Studio 2 m (2)");
    expect(imported.lastVerifiedAt).toBeNull();
    expect(isProfileVerified(imported)).toBe(false);
  });

  it("rejects bad import files and skips bad profiles", () => {
    const s = createStoreFromLive(live, 1, "A", ids());
    expect(importProfiles(s, "{", 1).error).toBe("invalidFile");
    expect(importProfiles(s, '{"x":1}', 1).error).toBe("invalidFile");
    const r = importProfiles(
      s,
      JSON.stringify({
        profiles: [{ points: [1, 2] }, { ...live, name: "X" }],
      }),
      1,
    );
    expect(r.skipped).toBe(1);
    expect(r.importedIds).toHaveLength(1);
  });

  it("sanitizes untrusted profiles", () => {
    expect(sanitizeProfile(null)).toBeNull();
    expect(sanitizeProfile({ ...live, width: "0" })).toBeNull();
    const p = sanitizeProfile({
      ...live,
      width: 24,
      unitOfMeasure: "furlongs",
      displaySettings: { theme: "Neon", overlay: { grid: true, evil: 1 } },
      thickness: { enabled: true, lensHeight: -3, unit: "XX" },
    });
    expect(p).not.toBeNull();
    expect(p!.width).toBe("24");
    expect(p!.unitOfMeasure).toBe("IN");
    expect(p!.displaySettings.theme).toBe("Light");
    expect(p!.displaySettings.overlay.grid).toBe(true);
    expect((p!.displaySettings.overlay as any).evil).toBeUndefined();
    expect(p!.thickness.lensHeight).toBe(0);
    expect(p!.thickness.unit).toBe("IN");
  });
});
