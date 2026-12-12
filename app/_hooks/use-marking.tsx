"use client";

/**
 * Marking layer state (MARK-01..06): marking mode, the add/edit tools, the
 * chosen mark of the checklist and the global marking settings. Must be
 * rendered inside <PiecesProvider>. Marking data itself lives on the pieces.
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
import { Point } from "@/_lib/point";
import { apply, invert } from "@/_lib/pieces/geometry";
import {
  MARKING_SETTINGS_KEY,
  MarkTool,
  Marking,
  MarkingSettings,
  MarkingView,
  Piece,
  Pt,
  addMarking,
  buildMarking,
  currentMarking,
  defaultMarkingSettings,
  isDone,
  markingTypeOfTool,
  mirrorPoint,
  nextUndone,
  parseMarkingSettings,
  pieceMatrix,
  pointsNeeded,
  removeMarking,
  setDone,
  snapForTool,
  stepMarking,
  updateMarking,
} from "@/_lib/pieces";

export interface MarkingContextType {
  /** Marking mode: cut pieces and the selected piece show only their marks. */
  active: boolean;
  setActive: (on: boolean) => void;
  /** "marks": wrong-side marking. "placement": right-side placement guide. */
  view: MarkingView;
  setView: (v: MarkingView) => void;
  settings: MarkingSettings;
  setSettings: (s: Partial<MarkingSettings>) => void;

  tool: MarkTool | null;
  setTool: (t: MarkTool | null) => void;
  /** Points collected for the marking being added (piece-local, right side). */
  draft: Pt[];
  /** Text for the text tool. */
  text: string;
  setText: (t: string) => void;
  /** A click on the projection with a tool active (layout px). */
  addPoint: (layoutPoint: Point) => void;
  undoPoint: () => void;

  /** Mark highlighted on the projection. */
  current: Marking | null;
  chosenId: string | null;
  choose: (id: string | null) => void;
  step: (direction: 1 | -1) => void;
  /** Tick (or untick) a mark; ticking moves to the next open mark. */
  tick: (id?: string) => void;
  remove: (id: string) => void;
  update: (id: string, patch: Partial<Marking>) => void;
  toggleWrongSide: () => void;
  /** The wrong-side flip applies to the displayed piece. */
  wrongSideActive: (piece: Piece) => boolean;
}

const MarkingContext = createContext<MarkingContextType | null>(null);

export function useMarking(): MarkingContextType {
  const c = useContext(MarkingContext);
  if (!c) throw new Error("useMarking must be used inside <MarkingProvider>");
  return c;
}

export function useOptionalMarking(): MarkingContextType | null {
  return useContext(MarkingContext);
}

export function MarkingProvider({ children }: { children: ReactNode }) {
  const pieces = usePieces();
  const { selected, patternScale, updatePiece, patchPiece } = pieces;
  const [active, setActiveState] = useState(false);
  const [view, setView] = useState<MarkingView>("marks");
  const [settings, setSettingsState] = useState<MarkingSettings>(
    defaultMarkingSettings,
  );
  const [tool, setToolState] = useState<MarkTool | null>(null);
  const [draft, setDraft] = useState<Pt[]>([]);
  const [text, setText] = useState("");
  const [chosenId, setChosenId] = useState<string | null>(null);

  useEffect(() => {
    setSettingsState(
      parseMarkingSettings(localStorage.getItem(MARKING_SETTINGS_KEY)),
    );
  }, []);
  const setSettings = useCallback((s: Partial<MarkingSettings>) => {
    setSettingsState((old) => {
      const next = { ...old, ...s };
      try {
        localStorage.setItem(MARKING_SETTINGS_KEY, JSON.stringify(next));
      } catch {}
      return next;
    });
  }, []);

  const selectedId = selected?.id ?? null;
  useEffect(() => {
    setChosenId(null);
    setDraft([]);
  }, [selectedId]);

  const setTool = useCallback((t: MarkTool | null) => {
    setToolState(t);
    setDraft([]);
    if (t) setActiveState(true);
  }, []);
  const setActive = useCallback((on: boolean) => {
    setActiveState(on);
    if (!on) {
      setToolState(null);
      setDraft([]);
    }
  }, []);

  const wrongSideActive = useCallback(
    (piece: Piece) => active && view === "marks" && !!piece.wrongSide,
    [active, view],
  );

  const addPoint = useCallback(
    (layoutPoint: Point) => {
      if (!tool || !selected) return;
      let local: Pt;
      try {
        local = apply(invert(pieceMatrix(selected, patternScale)), layoutPoint);
      } catch {
        return;
      }
      // Clicks land on the displayed (possibly flipped) piece; store them as
      // right-side coordinates.
      if (wrongSideActive(selected))
        local = mirrorPoint(local, selected.anchor.x);
      const ctx = {
        outline: selected.outline,
        holes: selected.holes,
        text,
      };
      const next = [...draft, snapForTool(tool, draft.length, local, ctx)];
      if (next.length < pointsNeeded(tool)) {
        setDraft(next);
        return;
      }
      setDraft([]);
      const m = buildMarking(tool, next, ctx);
      if (!m) return;
      updatePiece(selected.id, (p) => addMarking(p, m));
      setChosenId(m.id);
      if (markingTypeOfTool(tool) === "text") setText("");
    },
    [tool, selected, patternScale, draft, text, updatePiece, wrongSideActive],
  );

  const undoPoint = useCallback(() => setDraft((d) => d.slice(0, -1)), []);

  const current = useMemo(
    () => (selected ? currentMarking(selected, view, chosenId) : null),
    [selected, view, chosenId],
  );

  const step = useCallback(
    (direction: 1 | -1) => {
      if (!selected) return;
      const id = stepMarking(selected, view, current?.id ?? null, direction);
      if (id) setChosenId(id);
    },
    [selected, view, current],
  );

  const tick = useCallback(
    (id?: string) => {
      if (!selected) return;
      const target = id ?? current?.id;
      if (!target) return;
      const was = isDone(selected, target);
      const updated = setDone(selected, target, !was);
      updatePiece(selected.id, (p) => setDone(p, target, !was));
      if (!was) setChosenId(nextUndone(updated, view, target));
    },
    [selected, current, view, updatePiece],
  );

  const remove = useCallback(
    (id: string) => {
      if (!selected) return;
      updatePiece(selected.id, (p) => removeMarking(p, id));
      setChosenId((c) => (c === id ? null : c));
    },
    [selected, updatePiece],
  );

  const update = useCallback(
    (id: string, patch: Partial<Marking>) => {
      if (!selected) return;
      updatePiece(selected.id, (p) => updateMarking(p, id, patch));
    },
    [selected, updatePiece],
  );

  const toggleWrongSide = useCallback(() => {
    if (selected) patchPiece(selected.id, { wrongSide: !selected.wrongSide });
  }, [selected, patchPiece]);

  const value = useMemo<MarkingContextType>(
    () => ({
      active,
      setActive,
      view,
      setView,
      settings,
      setSettings,
      tool,
      setTool,
      draft,
      text,
      setText,
      addPoint,
      undoPoint,
      current,
      chosenId,
      choose: setChosenId,
      step,
      tick,
      remove,
      update,
      toggleWrongSide,
      wrongSideActive,
    }),
    [
      active,
      setActive,
      view,
      settings,
      setSettings,
      tool,
      setTool,
      draft,
      text,
      addPoint,
      undoPoint,
      current,
      chosenId,
      step,
      tick,
      remove,
      update,
      toggleWrongSide,
      wrongSideActive,
    ],
  );

  return (
    <MarkingContext.Provider value={value}>{children}</MarkingContext.Provider>
  );
}
