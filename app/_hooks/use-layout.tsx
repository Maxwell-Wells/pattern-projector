"use client";

/**
 * React bindings for fabric layouts (LAY-*, FAB-*, PRJ-02/03, AFT-02,
 * NICHE-06). Lives inside <PiecesProvider> and builds on usePieces().
 *
 * Layout mode is opt-in: nothing here changes the normal whole-page or
 * piece views until the user opens the planner or projects a layout.
 *
 * Storage:
 *   layout:${fileName}        LayoutDoc (per file)
 *   fabricProfiles            fabric library (global, FAB-01)
 *   savedLayouts:${fileName}  named layouts per fabric width (AFT-02)
 */
import {
  ReactNode,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { usePieces } from "@/_hooks/use-pieces";
import { useOptionalSeams } from "@/_hooks/use-seams";
import { withCutLine } from "@/_lib/pieces/seam";
import {
  useTransformContext,
  useTransformerContext,
} from "@/_hooks/use-transform-context";
import Matrix from "ml-matrix";
import { Piece, materialKey } from "@/_lib/pieces";
import {
  FABRIC_LIBRARY_KEY,
  FabricProfile,
  Flaw,
  LayoutDoc,
  LayoutInstance,
  LayoutIssue,
  LayoutSettings,
  LayoutStats,
  LayoutStatus,
  MaterialLayout,
  PieceLayoutOptions,
  PlanContext,
  ProductionSettings,
  SavedLayout,
  applySavedLayout,
  autoNest,
  defaultPieceLayoutOptions,
  emptyLayoutDoc,
  layoutStats,
  layoutStatus,
  layoutStorageKey,
  moveInstance as moveInstancePure,
  newLayoutId,
  newMaterialLayout,
  parseFabricLibrary,
  parseLayoutDoc,
  parseSavedLayouts,
  planContext,
  savedLayoutsKey,
  sectionCount,
  serializeLayoutDoc,
  snapToMatch,
  syncInstances,
  validateLayout,
} from "@/_lib/layout";

export type LayoutTool = "none" | "flaw";

export interface LayoutContextType {
  doc: LayoutDoc;
  fabrics: FabricProfile[];
  /** Material keys used by the pieces, in first-use order. */
  materials: string[];
  activeKey: string | null;
  layout: MaterialLayout | null;
  fabric: FabricProfile | null;
  ctx: PlanContext | null;
  stats: LayoutStats | null;
  issues: LayoutIssue[];
  status: LayoutStatus;
  storageError: boolean;
  /** Pieces by id, for names. */
  pieceById: Map<string, Piece>;
  unitOfMeasure: string;

  setActiveMaterial: (key: string) => void;
  assignFabric: (key: string, fabricId: string | null) => void;
  saveFabric: (f: FabricProfile) => void;
  deleteFabric: (id: string) => void;
  addFlaw: (flaw: Omit<Flaw, "id">) => void;
  removeFlaw: (id: string) => void;
  setSettings: (s: Partial<LayoutSettings>) => void;
  setPieceOptions: (
    pieceId: string,
    patch: Partial<PieceLayoutOptions>,
  ) => void;
  optionsOf: (pieceId: string) => PieceLayoutOptions;
  setProduction: (p: Partial<ProductionSettings>) => void;
  acceptIssue: (key: string, accept: boolean) => void;

  setInstances: (instances: LayoutInstance[], undoable?: boolean) => void;
  updateInstance: (id: string, patch: Partial<LayoutInstance>) => void;
  moveInstance: (id: string, x: number, y: number) => void;
  runNest: (mode: "all" | "unplaced") => { unplaced: number };
  /** Place one tray instance at the first free spot. */
  placeInstance: (id: string) => boolean;
  /** After a drag: snap to the plaid/stripe phase (LAY-05). */
  finishDrag: (id: string) => void;
  /** Add new pieces (quilting units, leftovers) with layout options/positions. */
  addLayoutPieces: (
    list: {
      piece: Piece;
      options?: Partial<PieceLayoutOptions>;
      at?: { x: number; y: number };
    }[],
  ) => void;
  canUndo: boolean;
  undo: () => void;

  saved: SavedLayout[];
  saveLayout: (name: string) => void;
  loadSaved: (id: string) => void;
  deleteSaved: (id: string) => void;

  selectedInstance: string | null;
  selectInstance: (id: string | null) => void;

  plannerOpen: boolean;
  setPlannerOpen: (open: boolean) => void;
  projecting: boolean;
  setProjecting: (on: boolean) => void;
  /** Put the fabric's start corner on the calibrated table corner (a press). */
  placeFabricAtCorner: () => void;
  section: number;
  setSection: (i: number) => void;
  sections: number;
  /** Projected table length along the fabric (x), pt. */
  tableLength: number;
  tool: LayoutTool;
  setTool: (t: LayoutTool) => void;
  /** NICHE-06 view. */
  showLeftovers: boolean;
  setShowLeftovers: (on: boolean) => void;
  /** LAY-10 diagram underlay (in memory; persisted best-effort). */
  diagram: { dataUrl: string; length: number; opacity: number } | null;
  setDiagram: (
    d: { dataUrl: string; length: number; opacity: number } | null,
  ) => void;
}

const LayoutContext = createContext<LayoutContextType | null>(null);

export function useLayout(): LayoutContextType {
  const c = useContext(LayoutContext);
  if (!c) throw new Error("useLayout must be used inside <LayoutProvider>");
  return c;
}

export function useOptionalLayout(): LayoutContextType | null {
  return useContext(LayoutContext);
}

const SAVE_THROTTLE_MS = 300;
const UNDO_DEPTH = 20;

function sameInstances(a: LayoutInstance[], b: LayoutInstance[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    const x = a[i];
    const y = b[i];
    if (
      x.id !== y.id ||
      x.garment !== y.garment ||
      x.size !== y.size ||
      x.unfold !== y.unfold
    ) {
      return false;
    }
  }
  return true;
}

export function LayoutProvider({
  children,
  projecting,
  setProjecting,
  tableLengthPx,
}: {
  children: ReactNode;
  projecting: boolean;
  setProjecting: (on: boolean) => void;
  /** Length of the calibrated table along the fabric, CSS px. */
  tableLengthPx: number;
}) {
  const pieces = usePieces();
  const { fileName, patternScale, unitOfMeasure } = pieces;
  const [doc, setDoc] = useState<LayoutDoc>(() => emptyLayoutDoc(fileName));
  const [fabrics, setFabrics] = useState<FabricProfile[]>([]);
  const [saved, setSaved] = useState<SavedLayout[]>([]);
  const [storageError, setStorageError] = useState(false);
  const [selectedInstance, selectInstance] = useState<string | null>(null);
  const [plannerOpen, setPlannerOpen] = useState(false);
  const [section, setSectionState] = useState(0);
  const [tool, setTool] = useState<LayoutTool>("none");
  const [showLeftovers, setShowLeftovers] = useState(false);
  const [diagram, setDiagramState] =
    useState<LayoutContextType["diagram"]>(null);
  const [undoStack, setUndoStack] = useState<
    { key: string; instances: LayoutInstance[] }[]
  >([]);
  const transform = useTransformContext();
  const transformer = useTransformerContext();
  // Whole-page transform before projecting, restored when leaving.
  const savedTransform = useRef<Matrix | null>(null);
  const pendingPlacements = useRef(new Map<string, { x: number; y: number }>());
  // File whose stored doc is in `doc` (set in the same batch as the doc).
  const [loadedFile, setLoadedFile] = useState<string | null>(null);

  // Load per-file data and the global fabric library.
  useEffect(() => {
    setDoc(
      parseLayoutDoc(
        localStorage.getItem(layoutStorageKey(fileName)),
        fileName,
      ),
    );
    setSaved(
      parseSavedLayouts(localStorage.getItem(savedLayoutsKey(fileName))),
    );
    setFabrics(parseFabricLibrary(localStorage.getItem(FABRIC_LIBRARY_KEY)));
    setUndoStack([]);
    selectInstance(null);
    setSectionState(0);
    setLoadedFile(fileName);
  }, [fileName]);

  // Save (throttled, flushed on unload). Never lose work (D#27).
  const pending = useRef<LayoutDoc | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flush = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const d = pending.current;
    pending.current = null;
    if (!d) return;
    try {
      localStorage.setItem(layoutStorageKey(d.fileName), serializeLayoutDoc(d));
      setStorageError(false);
    } catch (e) {
      console.error("Could not save layout", e);
      setStorageError(true);
    }
  }, []);
  useEffect(() => {
    if (doc.updatedAt === 0 || doc.fileName !== fileName) return;
    pending.current = doc;
    if (!timer.current) timer.current = setTimeout(flush, SAVE_THROTTLE_MS);
  }, [doc, fileName, flush]);
  useEffect(() => {
    window.addEventListener("beforeunload", flush);
    window.addEventListener("pagehide", flush);
    return () => {
      window.removeEventListener("beforeunload", flush);
      window.removeEventListener("pagehide", flush);
      flush();
    };
  }, [flush]);

  const update = useCallback((f: (d: LayoutDoc) => LayoutDoc) => {
    setDoc((d) => ({ ...f(d), updatedAt: Date.now() }));
  }, []);

  const persistFabrics = useCallback((next: FabricProfile[]) => {
    setFabrics(next);
    try {
      localStorage.setItem(FABRIC_LIBRARY_KEY, JSON.stringify(next));
    } catch {
      setStorageError(true);
    }
  }, []);

  const persistSaved = useCallback(
    (next: SavedLayout[]) => {
      setSaved(next);
      try {
        localStorage.setItem(savedLayoutsKey(fileName), JSON.stringify(next));
      } catch {
        setStorageError(true);
      }
    },
    [fileName],
  );

  // Pieces as cut: with a seam allowance the cut line is laid out.
  const seams = useOptionalSeams();
  const seamGeometry = seams?.geometry;
  const [cutCache] = useState(
    () => new WeakMap<Piece, { g: unknown; cut: Piece }>(),
  );
  const cutPieces = useMemo(
    () =>
      pieces.pieces.map((p) => {
        const g = seamGeometry?.get(p.id) ?? null;
        const c = cutCache.get(p);
        if (c && c.g === g) return c.cut;
        const cut = withCutLine(p, g);
        cutCache.set(p, { g, cut });
        return cut;
      }),
    [pieces.pieces, seamGeometry, cutCache],
  );

  const materials = useMemo(() => {
    const keys: string[] = [];
    for (const p of pieces.pieces) {
      for (const c of p.cuts) {
        const k = materialKey(c);
        if (!keys.includes(k)) keys.push(k);
      }
    }
    return keys;
  }, [pieces.pieces]);

  const activeKey =
    doc.activeMaterial && materials.includes(doc.activeMaterial)
      ? doc.activeMaterial
      : materials[0] ?? null;
  const rawLayout = activeKey ? doc.layouts[activeKey] ?? null : null;
  const fabric = useMemo(
    () => fabrics.find((f) => f.id === rawLayout?.fabricId) ?? null,
    [fabrics, rawLayout?.fabricId],
  );

  // Keep instances in line with pieces' cut requirements and the fabric fold.
  useEffect(() => {
    if (loadedFile !== fileName || doc.fileName !== fileName) return;
    if (pieces.state.doc.fileName !== fileName) return;
    if (!activeKey || !fabric) return;
    const layout = doc.layouts[activeKey] ?? newMaterialLayout(activeKey);
    let synced = syncInstances(layout, cutPieces, fabric);
    if (pendingPlacements.current.size > 0) {
      synced = synced.map((i) => {
        const at = pendingPlacements.current.get(i.pieceId);
        if (!at || i.placed) return i;
        pendingPlacements.current.delete(i.pieceId);
        return { ...i, placed: true, x: at.x, y: at.y };
      });
    }
    if (doc.layouts[activeKey] && sameInstances(layout.instances, synced))
      return;
    update((d) => ({
      ...d,
      layouts: { ...d.layouts, [activeKey]: { ...layout, instances: synced } },
    }));
  }, [
    doc.layouts,
    doc.fileName,
    loadedFile,
    activeKey,
    fabric,
    cutPieces,
    pieces.state.doc.fileName,
    fileName,
    update,
  ]);

  const layout = rawLayout;
  const ctx = useMemo(
    () =>
      fabric
        ? planContext(
            cutPieces,
            doc.pieceOptions,
            fabric,
            patternScale,
            doc.settings,
          )
        : null,
    [fabric, cutPieces, doc.pieceOptions, patternScale, doc.settings],
  );
  const pieceById = useMemo(
    () => new Map(cutPieces.map((p) => [p.id, p])),
    [cutPieces],
  );
  const nameOf = useCallback((p: Piece) => {
    const name = p.name.trim() || "?";
    return p.number ? `${p.number}. ${name}` : name;
  }, []);
  const stats = useMemo(
    () => (ctx && layout ? layoutStats(ctx, layout.instances) : null),
    [ctx, layout],
  );
  const issues = useMemo(
    () => (ctx && layout ? validateLayout(ctx, layout, nameOf) : []),
    [ctx, layout, nameOf],
  );
  // A material without a fabric is a warning for the whole project (LAY-08).
  const missingFabric = materials.some((k) => !doc.layouts[k]?.fabricId);
  const baseStatus = layoutStatus(issues);
  const status: LayoutStatus =
    baseStatus === "green" && missingFabric ? "amber" : baseStatus;

  const tableLength = (tableLengthPx * 72) / 96;
  const sections = sectionCount(
    stats?.usedLength ?? 0,
    tableLength,
    doc.settings.sectionOverlap,
  );

  const setLayout = useCallback(
    (f: (l: MaterialLayout) => MaterialLayout) => {
      if (!activeKey) return;
      update((d) => ({
        ...d,
        layouts: {
          ...d.layouts,
          [activeKey]: f(d.layouts[activeKey] ?? newMaterialLayout(activeKey)),
        },
      }));
    },
    [activeKey, update],
  );

  const setInstances = useCallback(
    (instances: LayoutInstance[], undoable = true) => {
      if (!activeKey) return;
      if (undoable && layout) {
        setUndoStack((s) =>
          [...s, { key: activeKey, instances: layout.instances }].slice(
            -UNDO_DEPTH,
          ),
        );
      }
      setLayout((l) => ({ ...l, instances }));
    },
    [activeKey, layout, setLayout],
  );

  const api = useMemo<LayoutContextType>(() => {
    const optionsOf = (id: string) =>
      doc.pieceOptions[id] ?? defaultPieceLayoutOptions();
    return {
      doc,
      fabrics,
      materials,
      activeKey,
      layout,
      fabric,
      ctx,
      stats,
      issues,
      status,
      storageError,
      pieceById,
      unitOfMeasure,
      setActiveMaterial: (key) => {
        update((d) => ({ ...d, activeMaterial: key }));
        selectInstance(null);
        setSectionState(0);
      },
      assignFabric: (key, fabricId) =>
        update((d) => ({
          ...d,
          layouts: {
            ...d.layouts,
            [key]: { ...(d.layouts[key] ?? newMaterialLayout(key)), fabricId },
          },
        })),
      saveFabric: (f) => {
        const exists = fabrics.some((x) => x.id === f.id);
        persistFabrics(
          exists
            ? fabrics.map((x) => (x.id === f.id ? f : x))
            : [...fabrics, f],
        );
      },
      deleteFabric: (id) => persistFabrics(fabrics.filter((x) => x.id !== id)),
      addFlaw: (flaw) => {
        if (!fabric) return;
        const next = {
          ...fabric,
          flaws: [...fabric.flaws, { ...flaw, id: newLayoutId() }],
        };
        persistFabrics(fabrics.map((x) => (x.id === next.id ? next : x)));
      },
      removeFlaw: (id) => {
        if (!fabric) return;
        const next = {
          ...fabric,
          flaws: fabric.flaws.filter((f) => f.id !== id),
        };
        persistFabrics(fabrics.map((x) => (x.id === next.id ? next : x)));
      },
      setSettings: (s) =>
        update((d) => ({ ...d, settings: { ...d.settings, ...s } })),
      setPieceOptions: (id, patch) =>
        update((d) => ({
          ...d,
          pieceOptions: {
            ...d.pieceOptions,
            [id]: {
              ...(d.pieceOptions[id] ?? defaultPieceLayoutOptions()),
              ...patch,
            },
          },
        })),
      optionsOf,
      setProduction: (p) =>
        setLayout((l) => ({ ...l, production: { ...l.production, ...p } })),
      acceptIssue: (key, accept) =>
        setLayout((l) => ({
          ...l,
          accepted: accept
            ? Array.from(new Set([...l.accepted, key]))
            : l.accepted.filter((k) => k !== key),
        })),
      setInstances,
      updateInstance: (id, patch) => {
        if (!layout) return;
        setInstances(
          layout.instances.map((i) => (i.id === id ? { ...i, ...patch } : i)),
        );
      },
      moveInstance: (id, x, y) => {
        if (!layout || !ctx) return;
        setInstances(
          layout.instances.map((i) =>
            i.id === id ? moveInstancePure(ctx, i, x, y) : i,
          ),
          false,
        );
      },
      runNest: (mode) => {
        if (!layout || !ctx) return { unplaced: 0 };
        const out = autoNest(ctx, layout.instances, {
          mode,
          trials: 12,
          timeBudgetMs: 2500,
          groupByGarment: layout.production.enabled,
        });
        setInstances(out.instances);
        return { unplaced: out.result.unplaced.length };
      },
      placeInstance: (id) => {
        if (!layout || !ctx) return false;
        const tmp = layout.instances.map((i) =>
          i.id !== id && !i.placed ? { ...i, locked: true } : i,
        );
        const out = autoNest(ctx, tmp, { mode: "unplaced", trials: 1 });
        const placed = out.instances.find((i) => i.id === id);
        if (!placed?.placed) return false;
        setInstances(layout.instances.map((i) => (i.id === id ? placed : i)));
        return true;
      },
      finishDrag: (id) => {
        if (!layout || !ctx) return;
        const next = snapToMatch(ctx, layout.instances, id);
        if (next !== layout.instances) setInstances(next, false);
      },
      addLayoutPieces: (list) => {
        for (const { piece, options, at } of list) {
          pieces.addPiece(piece, false);
          if (options) {
            update((d) => ({
              ...d,
              pieceOptions: {
                ...d.pieceOptions,
                [piece.id]: { ...defaultPieceLayoutOptions(), ...options },
              },
            }));
          }
          if (at) pendingPlacements.current.set(piece.id, at);
        }
      },
      canUndo: undoStack.some((u) => u.key === activeKey),
      undo: () => {
        const idx = undoStack.map((u) => u.key).lastIndexOf(activeKey ?? "");
        if (idx < 0) return;
        const entry = undoStack[idx];
        setUndoStack((s) => s.filter((_, i) => i !== idx));
        setLayout((l) => ({ ...l, instances: entry.instances }));
      },
      saved,
      saveLayout: (name) => {
        if (!layout || !fabric || !activeKey) return;
        persistSaved([
          ...saved,
          {
            id: newLayoutId(),
            name,
            materialKey: activeKey,
            fabricWidth: fabric.width,
            fabricName: fabric.name,
            fold: fabric.fold,
            instances: layout.instances,
            savedAt: Date.now(),
          },
        ]);
      },
      loadSaved: (id) => {
        const s = saved.find((x) => x.id === id);
        if (!s || !layout) return;
        setInstances(applySavedLayout(layout.instances, s));
      },
      deleteSaved: (id) => persistSaved(saved.filter((x) => x.id !== id)),
      selectedInstance,
      selectInstance,
      plannerOpen,
      setPlannerOpen,
      projecting,
      setProjecting: (on) => {
        if (on === projecting) return;
        if (on) {
          savedTransform.current = transform.clone();
          pieces.select(null);
        } else {
          setTool("none");
          if (savedTransform.current) {
            transformer.setLocalTransform(savedTransform.current);
            savedTransform.current = null;
          }
        }
        setProjecting(on);
      },
      placeFabricAtCorner: () => transformer.setLocalTransform(Matrix.eye(3)),
      section: Math.min(section, sections - 1),
      setSection: (i) =>
        setSectionState(Math.max(0, Math.min(sections - 1, i))),
      sections,
      tableLength,
      tool,
      setTool,
      showLeftovers,
      setShowLeftovers,
      diagram,
      setDiagram: (d) => {
        setDiagramState(d);
        try {
          const key = `layoutDiagram:${fileName}`;
          if (d) localStorage.setItem(key, JSON.stringify(d));
          else localStorage.removeItem(key);
        } catch {
          // Large images may not fit; the underlay still works this session.
        }
      },
    };
  }, [
    doc,
    fabrics,
    materials,
    activeKey,
    layout,
    fabric,
    ctx,
    stats,
    issues,
    status,
    storageError,
    pieceById,
    unitOfMeasure,
    update,
    persistFabrics,
    persistSaved,
    setLayout,
    setInstances,
    undoStack,
    saved,
    selectedInstance,
    plannerOpen,
    projecting,
    setProjecting,
    transform,
    transformer,
    pieces,
    section,
    sections,
    tableLength,
    tool,
    showLeftovers,
    diagram,
    fileName,
  ]);

  // Restore the diagram underlay for this file.
  useEffect(() => {
    try {
      const raw = localStorage.getItem(`layoutDiagram:${fileName}`);
      const d = raw ? JSON.parse(raw) : null;
      setDiagramState(
        d && typeof d.dataUrl === "string" && typeof d.length === "number"
          ? {
              dataUrl: d.dataUrl,
              length: d.length,
              opacity: Number(d.opacity) || 0.4,
            }
          : null,
      );
    } catch {
      setDiagramState(null);
    }
  }, [fileName]);

  return (
    <LayoutContext.Provider value={api}>{children}</LayoutContext.Provider>
  );
}
