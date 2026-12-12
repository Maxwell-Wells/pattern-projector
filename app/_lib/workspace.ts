/**
 * Per-file working state ("workspace"): the pattern's local transform, the
 * line-tool lines and the pattern scale, plus their undo/redo history.
 *
 * Everything here is pure so it can be unit tested. Storage access goes
 * through a minimal Storage-like interface (localStorage in the app).
 *
 * The original pattern file is never modified: all of this is an overlay of
 * user edits that can be undone, redone or reset at any time.
 */
import Matrix from "ml-matrix";
import { Line } from "@/_lib/interfaces/line";
import {
  History,
  HistoryOptions,
  canRedo,
  canUndo,
  createHistory,
  push,
  redo,
  replacePresent,
  trim,
  undo,
} from "@/_lib/history";
import localTransformReducer, {
  LocalTransformAction,
} from "@/_reducers/localTransformReducer";
import PatternScaleReducer, {
  PatternScaleAction,
} from "@/_reducers/patternScaleReducer";

export interface WorkspaceSnapshot {
  /** Local (pattern to mat) transform as a row-major 3x3 array. */
  transform: number[];
  /** Line-tool lines in pattern coordinates. */
  lines: Line[];
  patternScale: string;
}

export interface WorkspaceState {
  fileName: string;
  history: History<WorkspaceSnapshot>;
  /**
   * Temporary transform used while magnifying or zoomed out. It is never
   * recorded in history or saved, so a reload always restores the real
   * working position, not an inspection view.
   */
  view: number[] | null;
  selectedLine: number;
  /** True until the pattern has been positioned once (by the app or the user). */
  autoCenterPending: boolean;
  /** Summary of what was restored from storage for this file, if anything. */
  restored: RestoreSummary | null;
  /** Increments every time a file is loaded. */
  loadCount: number;
}

export interface RestoreSummary {
  lineCount: number;
  moved: boolean;
  patternScale: string;
  undoSteps: number;
}

export interface SavedWorkspace {
  transform: number[] | null;
  lines: Line[] | null;
  patternScale: string | null;
  past: WorkspaceSnapshot[];
  future: WorkspaceSnapshot[];
  selectedLine: number;
}

export type WorkspaceAction =
  | { type: "load"; fileName: string; saved: SavedWorkspace | null }
  | {
      type: "edit";
      transform?: LocalTransformAction[];
      lines?: Line[];
      patternScale?: PatternScaleAction;
      selectedLine?: number;
      /** While magnifying/zoomed out, transform edits only change the view. */
      viewMode?: boolean;
      key?: string;
      windowMs?: number;
      now?: number;
    }
  | { type: "auto-center"; transform: LocalTransformAction }
  | { type: "undo" }
  | { type: "redo" }
  | { type: "select-line"; index: number };

export const IDENTITY = [1, 0, 0, 0, 1, 0, 0, 0, 1];
export const DEFAULT_PATTERN_SCALE = "1.00";
/** Undo steps kept on each side when saving to storage. */
export const SAVED_HISTORY_LIMIT = 50;
const EPSILON = 1e-9;

export const historyOptions: HistoryOptions<WorkspaceSnapshot> = {
  equals: snapshotEquals,
  limit: 200,
};

export function defaultSnapshot(): WorkspaceSnapshot {
  return {
    transform: IDENTITY.slice(),
    lines: [],
    patternScale: DEFAULT_PATTERN_SCALE,
  };
}

export function createWorkspaceState(fileName: string): WorkspaceState {
  return {
    fileName,
    history: createHistory(defaultSnapshot()),
    view: null,
    selectedLine: -1,
    autoCenterPending: true,
    restored: null,
    loadCount: 0,
  };
}

// Matrix helpers

export function matrixToArray(m: Matrix): number[] {
  return m.to1DArray();
}

export function arrayToMatrix(a: number[]): Matrix {
  return Matrix.from1DArray(3, 3, a);
}

export function numbersEqual(a: number[], b: number[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (Math.abs(a[i] - b[i]) > EPSILON) return false;
  }
  return true;
}

export function linesEqual(a: Line[], b: Line[]): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    for (const end of [0, 1]) {
      if (
        Math.abs(a[i][end].x - b[i][end].x) > EPSILON ||
        Math.abs(a[i][end].y - b[i][end].y) > EPSILON
      ) {
        return false;
      }
    }
  }
  return true;
}

export function snapshotEquals(
  a: WorkspaceSnapshot,
  b: WorkspaceSnapshot,
): boolean {
  return (
    a === b ||
    (a.patternScale === b.patternScale &&
      numbersEqual(a.transform, b.transform) &&
      linesEqual(a.lines, b.lines))
  );
}

function applyTransformActions(
  transform: number[],
  actions: LocalTransformAction[],
): number[] {
  let m = arrayToMatrix(transform);
  for (const action of actions) {
    m = localTransformReducer(m, action);
  }
  return matrixToArray(m);
}

function clampSelection(selected: number, lines: Line[]): number {
  return selected >= lines.length ? lines.length - 1 : selected;
}

export function currentTransform(state: WorkspaceState): number[] {
  return state.view ?? state.history.present.transform;
}

export function workspaceCanUndo(state: WorkspaceState): boolean {
  return canUndo(state.history);
}

export function workspaceCanRedo(state: WorkspaceState): boolean {
  return canRedo(state.history);
}

export function workspaceReducer(
  state: WorkspaceState,
  action: WorkspaceAction,
): WorkspaceState {
  switch (action.type) {
    case "load": {
      const saved = action.saved;
      const present: WorkspaceSnapshot = {
        transform: saved?.transform ?? IDENTITY.slice(),
        lines: saved?.lines ?? [],
        patternScale: saved?.patternScale ?? DEFAULT_PATTERN_SCALE,
      };
      const restored = saved ? summarize(present, saved) : null;
      return {
        fileName: action.fileName,
        history: createHistory(present, saved?.past ?? [], saved?.future ?? []),
        view: null,
        selectedLine: clampSelection(saved?.selectedLine ?? -1, present.lines),
        autoCenterPending: !saved?.transform,
        restored,
        loadCount: state.loadCount + 1,
      };
    }
    case "edit": {
      const present = state.history.present;
      let view = state.view;
      let transform = present.transform;
      let autoCenterPending = state.autoCenterPending;
      if (action.transform && action.transform.length > 0) {
        if (action.viewMode) {
          view = applyTransformActions(view ?? transform, action.transform);
        } else {
          transform = applyTransformActions(transform, action.transform);
          autoCenterPending = false;
        }
      }
      if (!action.viewMode) {
        view = null;
      }
      const next: WorkspaceSnapshot = {
        transform,
        lines: action.lines ?? present.lines,
        patternScale: action.patternScale
          ? PatternScaleReducer(present.patternScale, action.patternScale)
          : present.patternScale,
      };
      const history = push(
        state.history,
        next,
        { key: action.key, windowMs: action.windowMs, now: action.now },
        historyOptions,
      );
      const selectedLine = clampSelection(
        action.selectedLine ?? state.selectedLine,
        history.present.lines,
      );
      if (
        history === state.history &&
        view === state.view &&
        selectedLine === state.selectedLine &&
        autoCenterPending === state.autoCenterPending
      ) {
        return state;
      }
      return { ...state, history, view, selectedLine, autoCenterPending };
    }
    case "auto-center": {
      // Initial positioning of a freshly opened file. It is not a user edit,
      // so it isn't an undo step, and it never overrides a restored position.
      if (!state.autoCenterPending || state.view !== null) {
        return state;
      }
      const present = state.history.present;
      return {
        ...state,
        autoCenterPending: false,
        history: replacePresent(state.history, {
          ...present,
          transform: applyTransformActions(present.transform, [
            action.transform,
          ]),
        }),
      };
    }
    case "undo":
    case "redo": {
      if (state.view !== null) {
        // Never jump while magnifying or zoomed out.
        return state;
      }
      const history =
        action.type === "undo" ? undo(state.history) : redo(state.history);
      if (history === state.history) {
        return state;
      }
      return {
        ...state,
        history,
        autoCenterPending: false,
        selectedLine: clampSelection(state.selectedLine, history.present.lines),
      };
    }
    case "select-line": {
      const selectedLine = clampSelection(
        action.index,
        state.history.present.lines,
      );
      return selectedLine === state.selectedLine
        ? state
        : { ...state, selectedLine };
    }
  }
}

function summarize(
  present: WorkspaceSnapshot,
  saved: SavedWorkspace,
): RestoreSummary | null {
  const summary = {
    lineCount: present.lines.length,
    moved:
      saved.transform !== null && !numbersEqual(present.transform, IDENTITY),
    patternScale: present.patternScale,
    undoSteps: saved.past.length,
  };
  const meaningful =
    summary.lineCount > 0 ||
    summary.moved ||
    Number(summary.patternScale) !== 1 ||
    summary.undoSteps > 0;
  return meaningful ? summary : null;
}

// Storage

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export const storageKeys = (fileName: string) => ({
  transform: `localTransform:${fileName}`,
  lines: `lines:${fileName}`,
  patternScale: `patternScale:${fileName}`,
  history: `history:${fileName}`,
  session: `session:${fileName}`,
});

function parseJson(raw: string | null): unknown {
  if (raw === null) return undefined;
  try {
    return JSON.parse(raw);
  } catch {
    return undefined;
  }
}

const isFiniteNumber = (n: unknown): n is number =>
  typeof n === "number" && Number.isFinite(n);

/** Accepts a 3x3 nested array (ml-matrix JSON) or a flat array of 9. */
export function parseTransform(value: unknown): number[] | null {
  if (!Array.isArray(value)) return null;
  const flat = Array.isArray(value[0]) ? value.flat() : value;
  if (flat.length !== 9 || !flat.every(isFiniteNumber)) return null;
  // A singular matrix would make the pattern disappear; reject it.
  const [a, b, c, d, e, f, g, h, i] = flat as number[];
  const det = a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g);
  if (Math.abs(det) < EPSILON) return null;
  return flat as number[];
}

const isPoint = (p: unknown): p is { x: number; y: number } =>
  typeof p === "object" &&
  p !== null &&
  isFiniteNumber((p as { x: unknown }).x) &&
  isFiniteNumber((p as { y: unknown }).y);

export function parseLines(value: unknown): Line[] | null {
  if (!Array.isArray(value)) return null;
  const lines: Line[] = [];
  for (const line of value) {
    if (!Array.isArray(line) || line.length !== 2) return null;
    if (!isPoint(line[0]) || !isPoint(line[1])) return null;
    lines.push([
      { x: line[0].x, y: line[0].y },
      { x: line[1].x, y: line[1].y },
    ]);
  }
  return lines;
}

export function parsePatternScale(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const n = Number(value);
  return value !== "" && Number.isFinite(n) && n > 0 ? value : null;
}

function parseSnapshot(value: unknown): WorkspaceSnapshot | null {
  if (typeof value !== "object" || value === null) return null;
  const v = value as Record<string, unknown>;
  const transform = parseTransform(v.transform);
  const lines = parseLines(v.lines);
  const patternScale = parsePatternScale(v.patternScale);
  if (!transform || !lines || !patternScale) return null;
  return { transform, lines, patternScale };
}

function parseSnapshots(value: unknown): WorkspaceSnapshot[] {
  if (!Array.isArray(value)) return [];
  const result: WorkspaceSnapshot[] = [];
  for (const item of value) {
    const snapshot = parseSnapshot(item);
    if (snapshot === null) return []; // Corrupt history: drop it, keep the present.
    result.push(snapshot);
  }
  return result;
}

/** Reads a file's saved workspace. Returns null if nothing was saved. */
export function loadWorkspace(
  storage: StorageLike,
  fileName: string,
): SavedWorkspace | null {
  const keys = storageKeys(fileName);
  const transform = parseTransform(parseJson(storage.getItem(keys.transform)));
  const lines = parseLines(parseJson(storage.getItem(keys.lines)));
  const patternScale = parsePatternScale(
    parseJson(storage.getItem(keys.patternScale)),
  );
  const history = parseJson(storage.getItem(keys.history)) as
    | { past?: unknown; future?: unknown }
    | undefined;
  const session = parseJson(storage.getItem(keys.session)) as
    | { selectedLine?: unknown }
    | undefined;

  const past = parseSnapshots(history?.past);
  const future = parseSnapshots(history?.future);
  if (
    transform === null &&
    lines === null &&
    patternScale === null &&
    past.length === 0 &&
    future.length === 0
  ) {
    return null;
  }
  const selectedLine = session?.selectedLine;
  return {
    transform,
    lines,
    patternScale,
    past,
    future,
    selectedLine:
      isFiniteNumber(selectedLine) && Number.isInteger(selectedLine)
        ? selectedLine
        : -1,
  };
}

/** Saves a file's workspace. Magnify/zoom views are never saved. */
export function saveWorkspace(storage: StorageLike, state: WorkspaceState) {
  const keys = storageKeys(state.fileName);
  const present = state.history.present;
  const history = trim(state.history, SAVED_HISTORY_LIMIT);
  storage.setItem(
    keys.transform,
    JSON.stringify(arrayToMatrix(present.transform).to2DArray()),
  );
  storage.setItem(keys.lines, JSON.stringify(present.lines));
  storage.setItem(keys.patternScale, JSON.stringify(present.patternScale));
  storage.setItem(
    keys.history,
    JSON.stringify({ version: 1, past: history.past, future: history.future }),
  );
  storage.setItem(
    keys.session,
    JSON.stringify({ selectedLine: state.selectedLine, savedAt: Date.now() }),
  );
}
