"use client";

/**
 * Seam allowances, derived pieces and truing (EDIT-01/07/08/10, DISP-04,
 * NICHE-05) on top of usePieces(). Holds display settings (global), the
 * project's default allowances (per file), computed seam geometry per piece,
 * the seam tools and the temporary truing view.
 */
import {
  ReactNode,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { usePieces } from "@/_hooks/use-pieces";
import {
  Piece,
  SEAM_SETTINGS_KEY,
  SeamDefaults,
  SeamDisplaySettings,
  SeamGeometry,
  SeamSpec,
  defaultSeamDefaults,
  defaultSeamDisplaySettings,
  newSeamSpec,
  parseSeamDefaults,
  parseSeamDisplaySettings,
  pieceSeamGeometry,
  seamDefaultsKey,
  sizeScaleOf,
} from "@/_lib/pieces";
import { Point } from "@/_lib/point";

export type SeamTool = "none" | "edges" | "corners" | "dart" | "roll" | "place";

export interface TruingState {
  aId: string;
  aEdge: number;
  bId: string;
  bEdge: number;
  jointA: "start" | "end";
  alternate: boolean;
}

export interface SeamsContextType {
  display: SeamDisplaySettings;
  setDisplay: (s: Partial<SeamDisplaySettings>) => void;
  defaults: SeamDefaults;
  setDefaults: (s: Partial<SeamDefaults>) => void;
  /** Seam geometry per piece id (null without an enabled spec). */
  geometry: Map<string, SeamGeometry | null>;
  sizeScale: (p: Piece) => number;

  /** Edges selected on the selected piece. */
  selectedEdges: number[];
  setSelectedEdges: (e: number[]) => void;
  tool: SeamTool;
  setTool: (t: SeamTool) => void;
  /** Draft points of the dart/roll/place tools, layout px. */
  draft: Point[];
  setDraft: (d: Point[]) => void;
  /** Whether a seam panel is open (shows edge numbers on the projection). */
  editing: boolean;
  setEditing: (on: boolean) => void;

  truing: TruingState | null;
  setTruing: (t: TruingState | null) => void;

  /** Spec of a piece, creating a default one (not saved) if missing. */
  specOf: (p: Piece) => SeamSpec;
  /** Update a piece's seam spec (creates it if missing). */
  updateSeam: (id: string, f: (s: SeamSpec, p: Piece) => SeamSpec) => void;
}

const SeamsContext = createContext<SeamsContextType | null>(null);

export function useSeams(): SeamsContextType {
  const ctx = useContext(SeamsContext);
  if (!ctx) throw new Error("useSeams must be used inside <SeamProvider>");
  return ctx;
}

export function useOptionalSeams(): SeamsContextType | null {
  return useContext(SeamsContext);
}

export function SeamProvider({ children }: { children: ReactNode }) {
  const pieces = usePieces();
  const { fileName, patternScale, selected } = pieces;
  const [display, setDisplayState] = useState(defaultSeamDisplaySettings);
  const [defaults, setDefaultsState] = useState(defaultSeamDefaults);
  const [selectedEdges, setSelectedEdges] = useState<number[]>([]);
  const [tool, setToolState] = useState<SeamTool>("none");
  const [draft, setDraft] = useState<Point[]>([]);
  const [editing, setEditing] = useState(false);
  const [truing, setTruing] = useState<TruingState | null>(null);

  useEffect(() => {
    setDisplayState(
      parseSeamDisplaySettings(localStorage.getItem(SEAM_SETTINGS_KEY)),
    );
  }, []);
  useEffect(() => {
    setDefaultsState(
      parseSeamDefaults(localStorage.getItem(seamDefaultsKey(fileName))),
    );
    setTruing(null);
  }, [fileName]);
  // Selection of edges belongs to one piece.
  const selectedId = selected?.id ?? null;
  useEffect(() => {
    setSelectedEdges([]);
    setDraft([]);
  }, [selectedId]);

  const setDisplay = useCallback((s: Partial<SeamDisplaySettings>) => {
    setDisplayState((old) => {
      const next = { ...old, ...s };
      try {
        localStorage.setItem(SEAM_SETTINGS_KEY, JSON.stringify(next));
      } catch {}
      return next;
    });
  }, []);
  const setDefaults = useCallback(
    (s: Partial<SeamDefaults>) => {
      setDefaultsState((old) => {
        const next = { ...old, ...s, chosen: true };
        try {
          localStorage.setItem(seamDefaultsKey(fileName), JSON.stringify(next));
        } catch {}
        return next;
      });
    },
    [fileName],
  );

  const sizeScale = useCallback(
    (p: Piece) => sizeScaleOf(p, patternScale),
    [patternScale],
  );

  // Geometry is cached per piece object (pieces are immutable records), so
  // moving a piece doesn't recompute it.
  const [cache] = useState(
    () => new WeakMap<Piece, { key: string; g: SeamGeometry | null }>(),
  );
  const geometry = useMemo(() => {
    const m = new Map<string, SeamGeometry | null>();
    const key = `${patternScale}|${defaults.allowance}|${defaults.hemAllowance}`;
    for (const p of pieces.pieces) {
      const c = cache.get(p);
      if (c && c.key === key) {
        m.set(p.id, c.g);
        continue;
      }
      let g: SeamGeometry | null = null;
      try {
        g = pieceSeamGeometry(p, defaults, sizeScaleOf(p, patternScale));
      } catch (e) {
        console.error("Seam geometry failed", e);
      }
      cache.set(p, { key, g });
      m.set(p.id, g);
    }
    return m;
  }, [pieces.pieces, patternScale, defaults, cache]);

  const setTool = useCallback(
    (t: SeamTool) => {
      setToolState(t);
      setDraft([]);
      if (t !== "none") pieces.setTool("select");
    },
    [pieces],
  );

  const specOf = useCallback(
    (p: Piece) => p.seam ?? newSeamSpec(p.outline),
    [],
  );
  const { updatePiece } = pieces;
  const updateSeam = useCallback(
    (id: string, f: (s: SeamSpec, p: Piece) => SeamSpec) =>
      updatePiece(id, (p) => ({
        ...p,
        seam: f(p.seam ?? newSeamSpec(p.outline), p),
      })),
    [updatePiece],
  );

  const value = useMemo<SeamsContextType>(
    () => ({
      display,
      setDisplay,
      defaults,
      setDefaults,
      geometry,
      sizeScale,
      selectedEdges,
      setSelectedEdges,
      tool,
      setTool,
      draft,
      setDraft,
      editing,
      setEditing,
      truing,
      setTruing,
      specOf,
      updateSeam,
    }),
    [
      display,
      setDisplay,
      defaults,
      setDefaults,
      geometry,
      sizeScale,
      selectedEdges,
      tool,
      setTool,
      draft,
      editing,
      truing,
      specOf,
      updateSeam,
    ],
  );
  return (
    <SeamsContext.Provider value={value}>{children}</SeamsContext.Provider>
  );
}
