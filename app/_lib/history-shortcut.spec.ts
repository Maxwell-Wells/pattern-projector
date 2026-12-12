import { getHistoryShortcut } from "./history-shortcut";

const e = (key: string, mods: Partial<Record<string, boolean>> = {}) => ({
  key,
  ctrlKey: false,
  metaKey: false,
  shiftKey: false,
  altKey: false,
  ...mods,
});

test("undo shortcuts", () => {
  expect(getHistoryShortcut(e("z", { ctrlKey: true }))).toBe("undo");
  expect(getHistoryShortcut(e("z", { metaKey: true }))).toBe("undo");
});

test("redo shortcuts", () => {
  expect(getHistoryShortcut(e("Z", { ctrlKey: true, shiftKey: true }))).toBe(
    "redo",
  );
  expect(getHistoryShortcut(e("z", { metaKey: true, shiftKey: true }))).toBe(
    "redo",
  );
  expect(getHistoryShortcut(e("y", { ctrlKey: true }))).toBe("redo");
});

test("plain keys are left alone", () => {
  expect(getHistoryShortcut(e("z"))).toBeNull();
  expect(getHistoryShortcut(e("Z", { shiftKey: true }))).toBeNull();
  expect(getHistoryShortcut(e("y"))).toBeNull();
  expect(
    getHistoryShortcut(e("z", { ctrlKey: true, altKey: true })),
  ).toBeNull();
});
