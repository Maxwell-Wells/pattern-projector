import {
  canRedo,
  canUndo,
  checkpoint,
  createHistory,
  push,
  redo,
  replacePresent,
  trim,
  undo,
} from "./history";

describe("history", () => {
  test("push, undo and redo", () => {
    let h = createHistory(1);
    h = push(h, 2, { now: 0 });
    h = push(h, 3, { now: 10 });
    expect(h.present).toBe(3);
    expect(canUndo(h)).toBe(true);
    expect(canRedo(h)).toBe(false);
    h = undo(h);
    expect(h.present).toBe(2);
    h = undo(h);
    expect(h.present).toBe(1);
    expect(canUndo(h)).toBe(false);
    expect(undo(h)).toBe(h);
    h = redo(h);
    h = redo(h);
    expect(h.present).toBe(3);
    expect(redo(h)).toBe(h);
  });

  test("push after undo clears redo", () => {
    let h = createHistory("a");
    h = push(h, "b");
    h = undo(h);
    h = push(h, "c");
    expect(h.present).toBe("c");
    expect(h.past).toEqual(["a"]);
    expect(canRedo(h)).toBe(false);
  });

  test("equal pushes are ignored", () => {
    const h = createHistory({ v: 1 });
    const equals = (a: { v: number }, b: { v: number }) => a.v === b.v;
    expect(push(h, { v: 1 }, {}, { equals })).toBe(h);
  });

  test("pushes with the same key inside the window coalesce", () => {
    let h = createHistory(0);
    h = push(h, 1, { key: "drag", now: 0 });
    h = push(h, 2, { key: "drag", now: 100 });
    h = push(h, 3, { key: "drag", now: 200 });
    expect(h.past).toEqual([0]);
    expect(undo(h).present).toBe(0);
  });

  test("coalescing stops after the window, on a new key or a checkpoint", () => {
    let h = createHistory(0);
    h = push(h, 1, { key: "nudge", now: 0, windowMs: 500 });
    h = push(h, 2, { key: "nudge", now: 1000, windowMs: 500 });
    expect(h.past).toEqual([0, 1]);
    h = push(h, 3, { key: "other", now: 1001 });
    expect(h.past).toEqual([0, 1, 2]);
    h = checkpoint(h);
    h = push(h, 4, { key: "other", now: 1002 });
    expect(h.past).toEqual([0, 1, 2, 3]);
    h = push(h, 5, { now: 1003 });
    h = push(h, 6, { now: 1004 });
    expect(h.past).toEqual([0, 1, 2, 3, 4, 5]);
  });

  test("a gesture that returns to its start leaves no step", () => {
    let h = createHistory(0);
    h = push(h, 1, { key: "g", now: 0 });
    h = push(h, 0, { key: "g", now: 1 });
    expect(h.past).toEqual([]);
    expect(h.present).toBe(0);
  });

  test("undo ends coalescing", () => {
    let h = createHistory(0);
    h = push(h, 1, { key: "g", now: 0 });
    h = push(h, 2, { key: "h", now: 1 });
    h = undo(h);
    h = push(h, 5, { key: "h", now: 2 });
    expect(h.past).toEqual([0, 1]);
  });

  test("limit drops the oldest steps", () => {
    let h = createHistory(0);
    for (let i = 1; i <= 10; i++) {
      h = push(h, i, {}, { limit: 3 });
    }
    expect(h.past).toEqual([7, 8, 9]);
  });

  test("replacePresent does not record a step", () => {
    let h = createHistory(0);
    h = push(h, 1);
    h = replacePresent(h, 2);
    expect(h.past).toEqual([0]);
    expect(undo(h).present).toBe(0);
  });

  test("trim keeps the nearest steps", () => {
    let h = createHistory(0);
    for (let i = 1; i <= 5; i++) h = push(h, i);
    h = undo(undo(undo(h)));
    const t = trim(h, 1);
    expect(t.past).toEqual([1]);
    expect(t.present).toBe(2);
    expect(t.future).toEqual([3]);
  });
});
