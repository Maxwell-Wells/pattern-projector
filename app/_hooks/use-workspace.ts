import {
  Dispatch,
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  useRef,
} from "react";
import Matrix from "ml-matrix";
import { Line } from "@/_lib/interfaces/line";
import { Point } from "@/_lib/point";
import {
  WorkspaceAction,
  WorkspaceState,
  arrayToMatrix,
  createWorkspaceState,
  currentTransform,
  loadWorkspace,
  saveWorkspace,
  workspaceCanRedo,
  workspaceCanUndo,
  workspaceReducer,
} from "@/_lib/workspace";
import { LocalTransformAction } from "@/_reducers/localTransformReducer";
import { PatternScaleAction } from "@/_reducers/patternScaleReducer";

/** Options for grouping continuous changes into one undo step. */
export interface EditOptions {
  key?: string;
  windowMs?: number;
}

export interface TransformerApi {
  setLocalTransform: (localTransform: Matrix, options?: EditOptions) => void;
  rotateToHorizontal: (line: Line) => void;
  flipAlong: (line: Line) => void;
  flipVertical: (centerPoint: Point) => void;
  flipHorizontal: (centerPoint: Point) => void;
  rotate: (centerPoint: Point, degrees: number) => void;
  recenter: (
    centerPoint: Point,
    layoutWidth: number,
    layoutHeight: number,
  ) => void;
  /** Reset and recentre in a single undo step. */
  resetAndRecenter: (
    centerPoint: Point,
    layoutWidth: number,
    layoutHeight: number,
  ) => void;
  /** Centre a freshly opened file, unless a saved position was restored. */
  autoCenter: (
    centerPoint: Point,
    layoutWidth: number,
    layoutHeight: number,
  ) => void;
  reset: () => void;
  translate: (p: Point) => void;
  align: (line: Line, to: Line) => void;
  magnify: (scale: number, point: Point) => void;
}

export interface LinesApi {
  lines: Line[];
  selectedLine: number;
  setSelectedLine: (index: number) => void;
  /** Replace the lines (one undo step, or coalesced by options.key). */
  setLines: (
    lines: Line[],
    options?: EditOptions & { selectedLine?: number },
  ) => void;
  /** Move the pattern and replace the lines as one undo step. */
  translateWithLines: (p: Point, lines: Line[]) => void;
}

export interface HistoryApi {
  undo: () => void;
  redo: () => void;
  canUndo: boolean;
  canRedo: boolean;
}

export interface Workspace {
  state: WorkspaceState;
  transform: Matrix;
  transformer: TransformerApi;
  linesApi: LinesApi;
  historyApi: HistoryApi;
  patternScale: string;
  dispatchPatternScaleAction: Dispatch<PatternScaleAction>;
  /** Switch to a file, restoring its saved state if there is any. */
  load: (fileName: string) => void;
}

const SAVE_DELAY_MS = 300;

function getStorage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

/**
 * Owns the per-file working state (transform, lines, pattern scale) and its
 * undo/redo history, and autosaves it to localStorage.
 *
 * @param viewMode true while magnifying or zoomed out: transform changes then
 * only affect the temporary view and are neither recorded nor saved.
 */
export default function useWorkspace(viewMode: boolean): Workspace {
  const [state, dispatchInternal] = useReducer(
    workspaceReducer,
    "default",
    createWorkspaceState,
  );
  const viewModeRef = useRef(viewMode);
  viewModeRef.current = viewMode;
  const stateRef = useRef(state);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const flush = useCallback(() => {
    if (saveTimer.current !== null) {
      clearTimeout(saveTimer.current);
      saveTimer.current = null;
    }
    const s = stateRef.current;
    // Nothing to save until a file has been opened.
    if (s.loadCount === 0) return;
    const storage = getStorage();
    if (!storage) return;
    try {
      saveWorkspace(storage, s);
    } catch (e) {
      // Storage full or unavailable: keep working, the state is still in memory.
      console.error("Could not save workspace", e);
    }
  }, []);

  // Autosave shortly after every change.
  useEffect(() => {
    if (stateRef.current === state) return;
    stateRef.current = state;
    if (state.loadCount === 0) return;
    if (saveTimer.current !== null) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(flush, SAVE_DELAY_MS);
  }, [state, flush]);

  // Save immediately when the page is hidden or closed.
  useEffect(() => {
    const onHide = () => flush();
    const onVisibility = () => {
      if (document.visibilityState === "hidden") flush();
    };
    window.addEventListener("pagehide", onHide);
    window.addEventListener("beforeunload", onHide);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("pagehide", onHide);
      window.removeEventListener("beforeunload", onHide);
      document.removeEventListener("visibilitychange", onVisibility);
      flush();
    };
  }, [flush]);

  const dispatch = useCallback((action: WorkspaceAction) => {
    dispatchInternal(action);
  }, []);

  const load = useCallback(
    (fileName: string) => {
      // Save the previous file's pending changes first.
      flush();
      const storage = getStorage();
      const saved = storage ? loadWorkspace(storage, fileName) : null;
      dispatch({ type: "load", fileName, saved });
    },
    [dispatch, flush],
  );

  const transformer = useMemo<TransformerApi>(() => {
    const edit = (transform: LocalTransformAction[], options?: EditOptions) =>
      dispatch({
        type: "edit",
        transform,
        viewMode: viewModeRef.current,
        key: options?.key,
        windowMs: options?.windowMs,
        now: Date.now(),
      });
    return {
      setLocalTransform: (localTransform, options) =>
        edit([{ type: "set", localTransform }], options),
      rotateToHorizontal: (line) =>
        edit([{ type: "rotate_to_horizontal", line }]),
      flipAlong: (line) => edit([{ type: "flip_along", line }]),
      translate: (p) => edit([{ type: "translate", p }]),
      flipVertical: (centerPoint) =>
        edit([{ type: "flip_vertical", centerPoint }]),
      flipHorizontal: (centerPoint) =>
        edit([{ type: "flip_horizontal", centerPoint }]),
      rotate: (centerPoint, degrees) =>
        edit([{ type: "rotate", centerPoint, degrees }]),
      recenter: (centerPoint, layoutWidth, layoutHeight) =>
        edit([{ type: "recenter", centerPoint, layoutWidth, layoutHeight }]),
      resetAndRecenter: (centerPoint, layoutWidth, layoutHeight) =>
        edit([
          { type: "reset" },
          { type: "recenter", centerPoint, layoutWidth, layoutHeight },
        ]),
      autoCenter: (centerPoint, layoutWidth, layoutHeight) =>
        dispatch({
          type: "auto-center",
          transform: {
            type: "recenter",
            centerPoint,
            layoutWidth,
            layoutHeight,
          },
        }),
      reset: () => edit([{ type: "reset" }]),
      align: (line, to) => edit([{ type: "align", line, to }]),
      magnify: (scale, point) => edit([{ type: "magnify", scale, point }]),
    };
  }, [dispatch]);

  const lines = state.history.present.lines;
  const selectedLine = state.selectedLine;
  const linesApi = useMemo<LinesApi>(
    () => ({
      lines,
      selectedLine,
      setSelectedLine: (index) => dispatch({ type: "select-line", index }),
      setLines: (newLines, options) =>
        dispatch({
          type: "edit",
          lines: newLines,
          selectedLine: options?.selectedLine,
          key: options?.key,
          windowMs: options?.windowMs,
          now: Date.now(),
        }),
      translateWithLines: (p, newLines) =>
        dispatch({
          type: "edit",
          transform: [{ type: "translate", p }],
          lines: newLines,
          viewMode: viewModeRef.current,
          now: Date.now(),
        }),
    }),
    [dispatch, lines, selectedLine],
  );

  const canUndo = workspaceCanUndo(state) && !viewMode;
  const canRedo = workspaceCanRedo(state) && !viewMode;
  const historyApi = useMemo<HistoryApi>(
    () => ({
      undo: () => dispatch({ type: "undo" }),
      redo: () => dispatch({ type: "redo" }),
      canUndo,
      canRedo,
    }),
    [dispatch, canUndo, canRedo],
  );

  const dispatchPatternScaleAction = useCallback(
    (action: PatternScaleAction) =>
      dispatch({
        type: "edit",
        patternScale: action,
        key: "pattern-scale",
        now: Date.now(),
      }),
    [dispatch],
  );

  const transformArray = currentTransform(state);
  const transform = useMemo(
    () => arrayToMatrix(transformArray),
    [transformArray],
  );

  return {
    state,
    transform,
    transformer,
    linesApi,
    historyApi,
    patternScale: state.history.present.patternScale,
    dispatchPatternScaleAction,
    load,
  };
}
