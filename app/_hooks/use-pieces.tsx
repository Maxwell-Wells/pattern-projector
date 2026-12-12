"use client";

/**
 * React bindings for the pattern-piece layer.
 *
 *   <PiecesProvider ...>   holds the pieces of the open file, display
 *                          settings, the active tool and the bridges to the
 *                          page (source raster, line tool, whole-page transform)
 *   usePieces()            the API every piece feature builds on
 *
 * See docs/piece-model.md.
 */
import {
  Dispatch,
  MutableRefObject,
  SetStateAction,
  ReactNode,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from "react";
import {
  useTransformContext,
  useTransformerContext,
} from "@/_hooks/use-transform-context";
import { Affine, apply, invert } from "@/_lib/pieces/geometry";
import {
  Piece,
  PiecesAction,
  PiecesState,
  PieceDisplaySettings,
  Placement,
  Pt,
  ShapeSpec,
  PIECE_SETTINGS_KEY,
  affineFromMatrix,
  alignGrainPlacement,
  createShapePiece,
  setQuantity,
  Material,
  defaultPieceDisplaySettings,
  flipPlacement,
  focusTransform,
  initialPiecesState,
  layoutToPattern,
  matrixFromAffine,
  nextUncutPieceId,
  nextUncutCopy,
  markNextCut,
  nudgePlacement,
  parseDoc,
  parseSettings,
  piecesReducer,
  piecesStorageKey,
  rotatePlacement,
  serializeDoc,
  stepPiece,
} from "@/_lib/pieces";
import { MarkingProvider } from "@/_hooks/use-marking";
import { Line } from "@/_lib/interfaces/line";
import { Point } from "@/_lib/point";
import { SeamProvider } from "@/_hooks/use-seams";

export type PieceTool =
  | "select"
  | "polygon"
  | "autodetect"
  | "grain"
  | "fold"
  /** Pick points on the selected piece for an alteration (see use-alter-ui). */
  | "pick";

export interface PiecesContextType {
  fileName: string;
  /** Pieces in cutting order. */
  pieces: Piece[];
  selected: Piece | null;
  state: PiecesState;
  dispatch: Dispatch<PiecesAction>;
  settings: PieceDisplaySettings;
  setSettings: (s: Partial<PieceDisplaySettings>) => void;

  tool: PieceTool;
  setTool: (t: PieceTool) => void;
  /** In-progress points of the polygon/grain/fold tools, in layout px. */
  draft: Point[];
  setDraft: Dispatch<SetStateAction<Point[]>>;
  /** Transient status shown to the user (e.g. an auto-detect failure key). */
  message: string | null;
  setMessage: (m: string | null) => void;
  storageError: boolean;

  /** Current page/layout context. */
  patternScale: number;
  layoutSignature: string;
  /** Centre of the calibrated grid, table px. */
  gridCenter: Point;
  unitOfMeasure: string;
  /** Whole-page transform (layout px → table px). */
  global: Affine;
  /** Container of the rendered source layout, for rasterising. */
  sourceRef: MutableRefObject<HTMLDivElement | null>;
  /** Bumped whenever the source pages finished rendering. */
  renderVersion: number;
  /** Disable piece interaction (calibrating, zoomed out, magnifying, line tool). */
  interactionDisabled: boolean;

  /** Line-tool bridge: the line tool publishes its lines (layout px). */
  lineTool: { lines: Line[]; selected: number };
  setLineTool: (lines: Line[], selected: number) => void;

  // Actions
  select: (id: string | null) => void;
  addPiece: (piece: Piece, select?: boolean) => void;
  updatePiece: (id: string, update: (p: Piece) => Piece) => void;
  patchPiece: (id: string, patch: Partial<Piece>) => void;
  placePiece: (id: string, placement: Placement) => void;
  removePiece: (id: string) => void;
  addShape: (
    shape: ShapeSpec,
    options?: {
      name?: string;
      material?: Material;
      quantity?: number;
      onFold?: boolean;
    },
  ) => void;
  nudge: (tableDelta: Pt) => void;
  rotate: (deg: number) => void;
  flip: (axis: "horizontal" | "vertical") => void;
  alignGrain: () => void;
  setFocus: (on: boolean) => void;
  step: (direction: 1 | -1) => void;
  /** Bring the selected piece to the centre with its grain on the table axis. */
  bringToCenter: (id?: string) => void;
  markCut: () => void;
  unmarkCut: () => void;
}

const PiecesContext = createContext<PiecesContextType | null>(null);

/** Access the piece layer. Throws outside a PiecesProvider. */
export function usePieces(): PiecesContextType {
  const ctx = useContext(PiecesContext);
  if (!ctx) throw new Error("usePieces must be used inside <PiecesProvider>");
  return ctx;
}

/** Like usePieces, but returns null outside a provider. */
export function useOptionalPieces(): PiecesContextType | null {
  return useContext(PiecesContext);
}

const SAVE_THROTTLE_MS = 250;

export function PiecesProvider({
  children,
  fileName,
  patternScale,
  layoutSignature,
  gridCenter,
  unitOfMeasure,
  renderVersion,
  interactionDisabled,
}: {
  children: ReactNode;
  fileName: string;
  patternScale: number;
  layoutSignature: string;
  gridCenter: Point;
  unitOfMeasure: string;
  renderVersion: number;
  interactionDisabled: boolean;
}) {
  const [state, dispatch] = useReducer(
    piecesReducer,
    fileName,
    initialPiecesState,
  );
  const [settings, setSettingsState] = useState<PieceDisplaySettings>(
    defaultPieceDisplaySettings,
  );
  const [tool, setToolState] = useState<PieceTool>("select");
  const [draft, setDraft] = useState<Point[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  const [storageError, setStorageError] = useState(false);
  const [lineTool, setLineToolState] = useState<{
    lines: Line[];
    selected: number;
  }>({ lines: [], selected: -1 });
  const sourceRef = useRef<HTMLDivElement | null>(null);

  const transform = useTransformContext();
  const transformer = useTransformerContext();
  const global = useMemo(() => affineFromMatrix(transform), [transform]);

  // Load pieces for this file.
  useEffect(() => {
    const doc = parseDoc(
      localStorage.getItem(piecesStorageKey(fileName)),
      fileName,
    );
    dispatch({ type: "load", doc });
    setToolState("select");
    setDraft([]);
  }, [fileName]);

  // Load global display settings once.
  useEffect(() => {
    setSettingsState(parseSettings(localStorage.getItem(PIECE_SETTINGS_KEY)));
  }, []);

  // Save after every change (throttled for drags, flushed on unload).
  const pending = useRef<PiecesState | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flush = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const s = pending.current;
    pending.current = null;
    if (!s) return;
    try {
      localStorage.setItem(
        piecesStorageKey(s.doc.fileName),
        serializeDoc(s.doc),
      );
      setStorageError(false);
    } catch (e) {
      console.error("Could not save pieces", e);
      setStorageError(true);
    }
  }, []);
  useEffect(() => {
    if (state.revision === 0 || state.doc.fileName !== fileName) return;
    pending.current = state;
    if (!timer.current) timer.current = setTimeout(flush, SAVE_THROTTLE_MS);
  }, [state, fileName, flush]);
  useEffect(() => {
    window.addEventListener("beforeunload", flush);
    window.addEventListener("pagehide", flush);
    return () => {
      window.removeEventListener("beforeunload", flush);
      window.removeEventListener("pagehide", flush);
      flush();
    };
  }, [flush]);

  const setSettings = useCallback((s: Partial<PieceDisplaySettings>) => {
    setSettingsState((old) => {
      const next = { ...old, ...s };
      localStorage.setItem(PIECE_SETTINGS_KEY, JSON.stringify(next));
      return next;
    });
  }, []);

  const pieces = state.doc.pieces;
  const selected = useMemo(
    () => pieces.find((p) => p.id === state.selectedId) ?? null,
    [pieces, state.selectedId],
  );

  const setLineTool = useCallback((lines: Line[], sel: number) => {
    setLineToolState((old) =>
      old.lines === lines && old.selected === sel
        ? old
        : { lines, selected: sel },
    );
  }, []);

  const setTool = useCallback((t: PieceTool) => {
    setToolState(t);
    setDraft([]);
    setMessage(null);
  }, []);

  const bringToCenter = useCallback(
    (id?: string) => {
      const p = pieces.find((x) => x.id === (id ?? state.selectedId));
      if (!p) return;
      const g = focusTransform(
        p,
        global,
        patternScale,
        gridCenter,
        settings.grainAxis,
      );
      transformer.setLocalTransform(matrixFromAffine(g));
    },
    [
      pieces,
      state.selectedId,
      global,
      patternScale,
      gridCenter,
      settings.grainAxis,
      transformer,
    ],
  );

  const api = useMemo<PiecesContextType>(() => {
    const withSelected = (f: (p: Piece) => void) => {
      if (selected) f(selected);
    };
    return {
      fileName,
      pieces,
      selected,
      state,
      dispatch,
      settings,
      setSettings,
      tool,
      setTool,
      draft,
      setDraft,
      message,
      setMessage,
      storageError,
      patternScale,
      layoutSignature,
      gridCenter,
      unitOfMeasure,
      global,
      sourceRef,
      renderVersion,
      interactionDisabled,
      lineTool,
      setLineTool,
      select: (id) => dispatch({ type: "select", id }),
      addPiece: (piece, select = true) =>
        dispatch({ type: "add", piece, select }),
      updatePiece: (id, update) => dispatch({ type: "update", id, update }),
      patchPiece: (id, patch) => dispatch({ type: "patch", id, patch }),
      placePiece: (id, placement) => dispatch({ type: "place", id, placement }),
      removePiece: (id) => dispatch({ type: "remove", id }),
      addShape: (shape, options = {}) => {
        // Place it at the centre of the table.
        let at = { x: 0, y: 0 };
        try {
          at = layoutToPattern(apply(invert(global), gridCenter), patternScale);
        } catch {}
        let piece = createShapePiece({ shape, at, pieces, name: options.name });
        const cut = piece.cuts[0];
        piece = setQuantity(
          {
            ...piece,
            onFold: !!options.onFold,
            cuts: [{ ...cut, material: options.material ?? cut.material }],
          },
          cut.id,
          options.quantity ?? 1,
        );
        dispatch({ type: "add", piece, select: true });
      },
      nudge: (d) =>
        withSelected((p) =>
          dispatch({
            type: "place",
            id: p.id,
            placement: nudgePlacement(p.placement, d, global, patternScale),
          }),
        ),
      rotate: (deg) =>
        withSelected((p) => {
          const r = rotatePlacement(p, deg, global, settings.grainLock);
          if (r.ok) {
            dispatch({ type: "place", id: p.id, placement: r.placement });
            setMessage(null);
          } else {
            setMessage("napLocked");
          }
        }),
      flip: (axis) =>
        withSelected((p) =>
          dispatch({
            type: "place",
            id: p.id,
            placement: flipPlacement(p.placement, axis, global),
          }),
        ),
      alignGrain: () =>
        withSelected((p) => {
          const placement = alignGrainPlacement(
            p,
            global,
            patternScale,
            settings.grainAxis,
          );
          if (placement) dispatch({ type: "place", id: p.id, placement });
          else setMessage("noGrainline");
        }),
      setFocus: (on) => {
        dispatch({ type: "focus", on });
        if (on && !state.selectedId) {
          const first = stepPiece(pieces, null, 1, state.activeMaterial);
          if (first) {
            dispatch({ type: "select", id: first });
            if (settings.focusRecenter) bringToCenter(first);
          }
        }
      },
      step: (direction) => {
        const id = stepPiece(
          pieces,
          state.selectedId,
          direction,
          state.activeMaterial,
        );
        if (!id) return;
        dispatch({ type: "select", id });
        if (state.focus && settings.focusRecenter) bringToCenter(id);
      },
      bringToCenter,
      markCut: () =>
        withSelected((p) => {
          const now = Date.now();
          dispatch({ type: "markCut", id: p.id, now });
          if (!settings.autoAdvance) return;
          // Advance only once this piece has no uncut copy left.
          const marked = markNextCut(p, state.activeMaterial, now);
          if (nextUncutCopy(marked, state.activeMaterial)) return;
          const next = nextUncutPieceId(
            pieces.map((x) => (x.id === p.id ? marked : x)),
            p.id,
            state.activeMaterial,
          );
          if (next && next !== p.id) {
            dispatch({ type: "select", id: next });
            if (state.focus && settings.focusRecenter) bringToCenter(next);
          }
        }),
      unmarkCut: () =>
        withSelected((p) => dispatch({ type: "unmarkCut", id: p.id })),
    };
  }, [
    fileName,
    pieces,
    selected,
    state,
    settings,
    setSettings,
    tool,
    setTool,
    draft,
    message,
    storageError,
    patternScale,
    layoutSignature,
    gridCenter,
    unitOfMeasure,
    global,
    renderVersion,
    interactionDisabled,
    lineTool,
    bringToCenter,
    setLineTool,
  ]);

  return (
    <PiecesContext.Provider value={api}>
      <SeamProvider>
        <MarkingProvider>{children}</MarkingProvider>
      </SeamProvider>
    </PiecesContext.Provider>
  );
}
