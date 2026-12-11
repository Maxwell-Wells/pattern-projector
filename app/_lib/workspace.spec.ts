import {
  IDENTITY,
  StorageLike,
  WorkspaceState,
  createWorkspaceState,
  currentTransform,
  loadWorkspace,
  parseLines,
  parseTransform,
  saveWorkspace,
  storageKeys,
  workspaceCanRedo,
  workspaceCanUndo,
  workspaceReducer,
} from "./workspace";
import { Line } from "./interfaces/line";
import Matrix from "ml-matrix";

class MemoryStorage implements StorageLike {
  data = new Map<string, string>();
  getItem(key: string) {
    return this.data.get(key) ?? null;
  }
  setItem(key: string, value: string) {
    this.data.set(key, value);
  }
  removeItem(key: string) {
    this.data.delete(key);
  }
}

const line: Line = [
  { x: 0, y: 0 },
  { x: 96, y: 0 },
];

function loaded(fileName = "a.pdf"): WorkspaceState {
  return workspaceReducer(createWorkspaceState("default"), {
    type: "load",
    fileName,
    saved: null,
  });
}

describe("workspaceReducer", () => {
  test("transform edits are undoable and redoable", () => {
    let s = loaded();
    s = workspaceReducer(s, {
      type: "edit",
      transform: [{ type: "translate", p: { x: 10, y: 5 } }],
    });
    expect(currentTransform(s)[2]).toBeCloseTo(10);
    expect(workspaceCanUndo(s)).toBe(true);
    s = workspaceReducer(s, { type: "undo" });
    expect(currentTransform(s)).toEqual(IDENTITY);
    expect(workspaceCanRedo(s)).toBe(true);
    s = workspaceReducer(s, { type: "redo" });
    expect(currentTransform(s)[5]).toBeCloseTo(5);
  });

  test("several transform actions form one undo step", () => {
    let s = loaded();
    s = workspaceReducer(s, {
      type: "edit",
      transform: [
        { type: "translate", p: { x: 10, y: 0 } },
        { type: "reset" },
        { type: "translate", p: { x: 3, y: 0 } },
      ],
    });
    expect(s.history.past.length).toBe(1);
    expect(currentTransform(s)[2]).toBeCloseTo(3);
  });

  test("line add and delete are undoable, selection is clamped", () => {
    let s = loaded();
    s = workspaceReducer(s, { type: "edit", lines: [line], selectedLine: 0 });
    expect(s.selectedLine).toBe(0);
    s = workspaceReducer(s, { type: "edit", lines: [], selectedLine: -1 });
    s = workspaceReducer(s, { type: "undo" });
    expect(s.history.present.lines).toEqual([line]);
    s = workspaceReducer(s, { type: "select-line", index: 0 });
    s = workspaceReducer(s, { type: "undo" });
    expect(s.history.present.lines).toEqual([]);
    expect(s.selectedLine).toBe(-1);
  });

  test("pattern scale edits are undoable", () => {
    let s = loaded();
    s = workspaceReducer(s, {
      type: "edit",
      patternScale: { type: "delta", delta: 0.1 },
    });
    expect(s.history.present.patternScale).toBe("1.10");
    s = workspaceReducer(s, { type: "undo" });
    expect(s.history.present.patternScale).toBe("1.00");
  });

  test("view mode changes the view only, and undo is blocked", () => {
    let s = loaded();
    s = workspaceReducer(s, {
      type: "edit",
      transform: [{ type: "translate", p: { x: 1, y: 0 } }],
    });
    s = workspaceReducer(s, {
      type: "edit",
      viewMode: true,
      transform: [{ type: "magnify", scale: 5, point: { x: 0, y: 0 } }],
    });
    expect(currentTransform(s)[0]).toBeCloseTo(5);
    expect(s.history.present.transform[0]).toBeCloseTo(1);
    expect(s.history.past.length).toBe(1);
    expect(workspaceReducer(s, { type: "undo" })).toBe(s);
    // Leaving view mode by restoring the saved transform adds no step.
    const restore = s.history.present.transform;
    s = workspaceReducer(s, {
      type: "edit",
      transform: [
        {
          type: "set",
          localTransform: Matrix.from1DArray(3, 3, restore),
        },
      ],
    });
    expect(s.view).toBeNull();
    expect(s.history.past.length).toBe(1);
  });

  test("drag gestures coalesce into one step", () => {
    let s = loaded();
    for (let i = 1; i <= 5; i++) {
      s = workspaceReducer(s, {
        type: "edit",
        transform: [{ type: "translate", p: { x: 1, y: 0 } }],
        key: "pan-1",
        now: i,
      });
    }
    expect(s.history.past.length).toBe(1);
    expect(currentTransform(s)[2]).toBeCloseTo(5);
  });

  test("auto-center only applies once and never over a restored transform", () => {
    let s = loaded();
    s = workspaceReducer(s, {
      type: "auto-center",
      transform: { type: "translate", p: { x: 50, y: 0 } },
    });
    expect(currentTransform(s)[2]).toBeCloseTo(50);
    expect(s.history.past.length).toBe(0);
    s = workspaceReducer(s, {
      type: "auto-center",
      transform: { type: "translate", p: { x: 50, y: 0 } },
    });
    expect(currentTransform(s)[2]).toBeCloseTo(50);

    const restored = workspaceReducer(createWorkspaceState("x"), {
      type: "load",
      fileName: "b.pdf",
      saved: {
        transform: [1, 0, 7, 0, 1, 0, 0, 0, 1],
        lines: null,
        patternScale: null,
        past: [],
        future: [],
        selectedLine: -1,
      },
    });
    expect(restored.autoCenterPending).toBe(false);
    expect(
      workspaceReducer(restored, {
        type: "auto-center",
        transform: { type: "reset" },
      }),
    ).toBe(restored);
  });
});

describe("storage", () => {
  test("round trip restores transform, lines, scale, history and selection", () => {
    const storage = new MemoryStorage();
    let s = loaded("pattern.pdf");
    s = workspaceReducer(s, { type: "edit", lines: [line], selectedLine: 0 });
    s = workspaceReducer(s, {
      type: "edit",
      transform: [{ type: "translate", p: { x: 12, y: 3 } }],
    });
    s = workspaceReducer(s, {
      type: "edit",
      patternScale: { type: "set", scale: "1.05" },
    });
    s = workspaceReducer(s, { type: "undo" });
    saveWorkspace(storage, s);

    const saved = loadWorkspace(storage, "pattern.pdf");
    expect(saved).not.toBeNull();
    let r = workspaceReducer(createWorkspaceState("default"), {
      type: "load",
      fileName: "pattern.pdf",
      saved,
    });
    expect(r.history.present).toEqual(s.history.present);
    expect(r.selectedLine).toBe(0);
    expect(r.history.past.length).toBe(2);
    expect(r.history.future.length).toBe(1);
    expect(r.restored).toEqual({
      lineCount: 1,
      moved: true,
      patternScale: "1.00",
      undoSteps: 2,
    });
    r = workspaceReducer(r, { type: "redo" });
    expect(r.history.present.patternScale).toBe("1.05");
  });

  test("view transforms are never saved", () => {
    const storage = new MemoryStorage();
    let s = loaded("p.pdf");
    s = workspaceReducer(s, {
      type: "edit",
      viewMode: true,
      transform: [{ type: "translate", p: { x: 99, y: 0 } }],
    });
    saveWorkspace(storage, s);
    expect(
      JSON.parse(storage.getItem(storageKeys("p.pdf").transform)!),
    ).toEqual([
      [1, 0, 0],
      [0, 1, 0],
      [0, 0, 1],
    ]);
  });

  test("nothing saved returns null and no restore summary", () => {
    const storage = new MemoryStorage();
    expect(loadWorkspace(storage, "none.pdf")).toBeNull();
    storage.setItem(
      storageKeys("id.pdf").transform,
      "[[1,0,0],[0,1,0],[0,0,1]]",
    );
    const s = workspaceReducer(createWorkspaceState("x"), {
      type: "load",
      fileName: "id.pdf",
      saved: loadWorkspace(storage, "id.pdf"),
    });
    expect(s.restored).toBeNull();
  });

  test("reads the legacy localTransform format", () => {
    const storage = new MemoryStorage();
    storage.setItem("localTransform:old.pdf", "[[1,0,5],[0,1,6],[0,0,1]]");
    expect(loadWorkspace(storage, "old.pdf")?.transform).toEqual([
      1, 0, 5, 0, 1, 6, 0, 0, 1,
    ]);
  });

  test("corrupt values are ignored", () => {
    expect(parseTransform("nope")).toBeNull();
    expect(
      parseTransform([
        [0, 0, 0],
        [0, 0, 0],
        [0, 0, 0],
      ]),
    ).toBeNull();
    expect(parseTransform([1, 2, 3])).toBeNull();
    expect(
      parseLines([
        [
          { x: 1, y: "a" },
          { x: 2, y: 2 },
        ],
      ]),
    ).toBeNull();
    expect(parseLines([])).toEqual([]);
    const storage = new MemoryStorage();
    storage.setItem("lines:c.pdf", "{not json");
    storage.setItem("history:c.pdf", '{"past":[{"bad":true}]}');
    expect(loadWorkspace(storage, "c.pdf")).toBeNull();
  });
});
