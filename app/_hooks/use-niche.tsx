"use client";

/**
 * React bindings for the niche modes (leather, quilting, foam, costume,
 * fabric outline). Builds on usePieces(): per-file niche data is saved under
 * `niche:${fileName}`, mode settings globally under `nicheModeSettings`.
 *
 * Physical things on the table (hide outline, quality zones, flaws, arrows)
 * are stored in table px, so they stay put when the page or a piece moves.
 * Piece footprints are projected into table px for the checks.
 */
import {
  Dispatch,
  ReactNode,
  SetStateAction,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { PiecesProvider, usePieces } from "@/_hooks/use-pieces";
import type { ComponentProps } from "react";
import { Piece, Pt, newId, pieceMatrix } from "@/_lib/pieces";
import { applyAll, compose } from "@/_lib/pieces/geometry";
import {
  ArrowKind,
  Footprint,
  Issue,
  ModeId,
  NicheDoc,
  NicheSettings,
  ZoneKind,
  checkFootprints,
  defaultNicheSettings,
  emptyNicheDoc,
  matchesPerformer,
  mmToTablePx,
  nicheStorageKey,
  NICHE_SETTINGS_KEY,
  parseNicheDoc,
  parseNicheSettings,
  serializeNicheDoc,
} from "@/_lib/niche";

export type NicheTool =
  | "none"
  | "hide"
  | "zone"
  | "flaw"
  | "backbone"
  | "stretch";

export interface NicheContextType {
  settings: NicheSettings;
  setModeEnabled: (id: ModeId, on: boolean) => void;
  updateSettings: (update: (s: NicheSettings) => NicheSettings) => void;
  doc: NicheDoc;
  updateDoc: (update: (d: NicheDoc) => NicheDoc) => void;

  tool: NicheTool;
  setTool: (t: NicheTool) => void;
  zoneKind: ZoneKind;
  setZoneKind: (k: ZoneKind) => void;
  /** In-progress points of the tracing tools, table px. */
  draft: Pt[];
  setDraft: Dispatch<SetStateAction<Pt[]>>;
  /** Finish the polygon being traced (hide outline or zone). */
  closeDraft: () => void;
  /** A tap at a table position while a tool is active. */
  tap: (p: Pt) => void;

  /** Edge of a piece highlighted by the foam panel. */
  highlight: { pieceId: string; edge: number } | null;
  setHighlight: (h: { pieceId: string; edge: number } | null) => void;

  /** Piece outlines in table px. */
  footprints: Footprint[];
  issues: Issue[];
  /** Whether the hide/zones/flaws checks are active. */
  checking: boolean;
  /** Passes the performer filter (costume mode). */
  isVisible: (piece: Piece) => boolean;
  isModeOn: (id: ModeId) => boolean;
}

const NicheContext = createContext<NicheContextType | null>(null);

export function useNiche(): NicheContextType {
  const ctx = useContext(NicheContext);
  if (!ctx) throw new Error("useNiche must be used inside <NicheProvider>");
  return ctx;
}

export function useOptionalNiche(): NicheContextType | null {
  return useContext(NicheContext);
}

export function NicheProvider({ children }: { children: ReactNode }) {
  const pieces = usePieces();
  const { fileName, global, patternScale } = pieces;
  const [settings, setSettings] = useState<NicheSettings>(defaultNicheSettings);
  const [doc, setDoc] = useState<NicheDoc>(() => emptyNicheDoc(fileName));
  const [tool, setToolState] = useState<NicheTool>("none");
  const [zoneKind, setZoneKind] = useState<ZoneKind>("avoid");
  const [draft, setDraft] = useState<Pt[]>([]);
  const [highlight, setHighlight] =
    useState<NicheContextType["highlight"]>(null);
  const loadedFor = useRef<string | null>(null);

  useEffect(() => {
    setSettings(parseNicheSettings(localStorage.getItem(NICHE_SETTINGS_KEY)));
  }, []);

  useEffect(() => {
    setDoc(
      parseNicheDoc(localStorage.getItem(nicheStorageKey(fileName)), fileName),
    );
    loadedFor.current = fileName;
    setToolState("none");
    setDraft([]);
    setHighlight(null);
  }, [fileName]);

  const updateSettings = useCallback(
    (update: (s: NicheSettings) => NicheSettings) => {
      setSettings((old) => {
        const next = update(old);
        try {
          localStorage.setItem(NICHE_SETTINGS_KEY, JSON.stringify(next));
        } catch (e) {
          console.error("Could not save mode settings", e);
        }
        return next;
      });
    },
    [],
  );

  const updateDoc = useCallback(
    (update: (d: NicheDoc) => NicheDoc) => {
      setDoc((old) => {
        const next = update(old);
        if (loadedFor.current === fileName) {
          try {
            localStorage.setItem(
              nicheStorageKey(fileName),
              serializeNicheDoc(next),
            );
          } catch (e) {
            console.error("Could not save niche data", e);
          }
        }
        return next;
      });
    },
    [fileName],
  );

  const setModeEnabled = useCallback(
    (id: ModeId, on: boolean) =>
      updateSettings((s) => ({ ...s, modes: { ...s.modes, [id]: on } })),
    [updateSettings],
  );

  const isModeOn = useCallback(
    (id: ModeId) => settings.modes[id],
    [settings.modes],
  );

  const setTool = useCallback(
    (t: NicheTool) => {
      setToolState(t);
      setDraft([]);
      if (t !== "none") pieces.setTool("select");
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [pieces.setTool],
  );

  // A tool of a mode that gets switched off can't stay active.
  useEffect(() => {
    const m = settings.modes;
    const allowed =
      tool === "none" ||
      (tool === "hide" && (m.leather || m.outline)) ||
      (m.leather && ["zone", "flaw", "backbone", "stretch"].includes(tool));
    if (!allowed) setTool("none");
  }, [settings.modes, tool, setTool]);

  const closeDraft = useCallback(() => {
    if (draft.length < 3) return;
    if (tool === "hide") {
      updateDoc((d) => ({ ...d, hide: draft }));
    } else if (tool === "zone") {
      updateDoc((d) => ({
        ...d,
        zones: [...d.zones, { id: newId(), kind: zoneKind, points: draft }],
      }));
    }
    setDraft([]);
    setToolState("none");
  }, [draft, tool, zoneKind, updateDoc]);

  const tap = useCallback(
    (p: Pt) => {
      if (tool === "flaw") {
        updateDoc((d) => ({
          ...d,
          flaws: [
            ...d.flaws,
            {
              id: newId(),
              at: p,
              radius: mmToTablePx(settings.leather.flawRadiusMm),
              hiddenOk: false,
            },
          ],
        }));
      } else if (tool === "backbone" || tool === "stretch") {
        if (draft.length === 0) {
          setDraft([p]);
        } else {
          const kind: ArrowKind = tool;
          updateDoc((d) => ({
            ...d,
            arrows: [...d.arrows, { id: newId(), kind, from: draft[0], to: p }],
          }));
          setDraft([]);
          setToolState("none");
        }
      } else if (tool === "hide" || tool === "zone") {
        setDraft((d) => [...d, p]);
      }
    },
    [tool, draft, settings.leather.flawRadiusMm, updateDoc],
  );

  const footprints = useMemo<Footprint[]>(
    () =>
      pieces.pieces.map((p) => {
        let outline: Pt[] = [];
        try {
          outline = applyAll(
            compose(global, pieceMatrix(p, patternScale)),
            p.outline,
          );
        } catch {}
        return { id: p.id, outline, hidden: p.niche?.hidden };
      }),
    [pieces.pieces, global, patternScale],
  );

  const checking =
    settings.modes.leather || (settings.modes.outline && doc.hide !== null);

  const issues = useMemo(
    () =>
      checking
        ? checkFootprints(footprints, {
            hide:
              settings.modes.leather || settings.modes.outline
                ? doc.hide
                : null,
            zones: settings.modes.leather ? doc.zones : [],
            flaws: settings.modes.leather ? doc.flaws : [],
          })
        : [],
    [checking, footprints, doc, settings.modes],
  );

  const isVisible = useCallback(
    (piece: Piece) =>
      !settings.modes.costume || matchesPerformer(piece, doc.performerFilter),
    [settings.modes.costume, doc.performerFilter],
  );

  const api = useMemo<NicheContextType>(
    () => ({
      settings,
      setModeEnabled,
      updateSettings,
      doc,
      updateDoc,
      tool,
      setTool,
      zoneKind,
      setZoneKind,
      draft,
      setDraft,
      closeDraft,
      tap,
      highlight,
      setHighlight,
      footprints,
      issues,
      checking,
      isVisible,
      isModeOn,
    }),
    [
      settings,
      setModeEnabled,
      updateSettings,
      doc,
      updateDoc,
      tool,
      setTool,
      zoneKind,
      draft,
      closeDraft,
      tap,
      highlight,
      footprints,
      issues,
      checking,
      isVisible,
      isModeOn,
    ],
  );

  return <NicheContext.Provider value={api}>{children}</NicheContext.Provider>;
}

/** PiecesProvider with the niche modes inside it (used by the calibrate page). */
export function PiecesNicheProvider({
  children,
  ...props
}: ComponentProps<typeof PiecesProvider>) {
  return (
    <PiecesProvider {...props}>
      <NicheProvider>{children}</NicheProvider>
    </PiecesProvider>
  );
}
