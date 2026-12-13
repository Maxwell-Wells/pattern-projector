import {
  CONCURRENT_MODES,
  FIXED_SHORTCUTS,
  allShortcuts,
  findConflicts,
  shortcutKeys,
} from "./shortcuts";
import { keyTokensFromEvent } from "./table-controls";

describe("shortcut registry", () => {
  it("has no duplicate bindings within modes that are active together", () => {
    expect(findConflicts()).toEqual([]);
  });

  it("detects a duplicate binding", () => {
    const conflicts = findConflicts([
      ...allShortcuts(),
      {
        id: "test.dup",
        keys: ["Key:k"],
        action: "test",
        feature: "test",
        modes: ["marking"],
      },
    ]);
    expect(conflicts.map((c) => c.ids)).toContainEqual(
      expect.arrayContaining(["controls.lock.toggle", "test.dup"]),
    );
  });

  it("keeps K as the lock (a safety feature)", () => {
    const owners = allShortcuts().filter((s) => s.keys.includes("Key:k"));
    expect(owners.map((s) => s.id)).toEqual(["controls.lock.toggle"]);
  });

  it("sends clicker keys to next/previous", () => {
    const next = allShortcuts().find((s) => s.id === "controls.line.next");
    const prev = allShortcuts().find((s) => s.id === "controls.line.previous");
    expect(next?.keys).toContain("Key:PageDown");
    expect(prev?.keys).toContain("Key:PageUp");
  });

  it("has unique ids and only known modes", () => {
    const ids = allShortcuts().map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    const modes = new Set(CONCURRENT_MODES.flat());
    for (const s of allShortcuts()) {
      for (const m of s.modes) expect(modes.has(m)).toBe(true);
    }
  });

  it("maps registry keys to KeyboardEvent.key values", () => {
    expect(shortcutKeys("pieces.focus")).toEqual(["F"]);
    expect(shortcutKeys("pieces.next")).toEqual(["n"]);
    expect(shortcutKeys("pieces.rotateLeft")).toEqual(["["]);
    expect(shortcutKeys("pieces.cancel")).toEqual(["Escape"]);
  });

  it("uses the same token format as the table controls", () => {
    for (const s of FIXED_SHORTCUTS) {
      for (const k of s.keys) {
        if (k.startsWith("Key:Ctrl+")) continue;
        const v = k.slice(4);
        const shift = v.startsWith("Shift+");
        const key = shift ? v.slice(6) : v;
        const eventKey = key.length === 1 && shift ? key.toUpperCase() : key;
        expect(keyTokensFromEvent({ key: eventKey, shiftKey: shift })).toEqual([
          k,
        ]);
      }
    }
  });
});
