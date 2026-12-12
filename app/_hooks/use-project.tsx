"use client";

/**
 * Project context for the calibrate page: the open project (if any), its
 * notes, versions, bundles, session start, chalk-label and warning settings,
 * and the single-piece re-cut state. Builds on usePieces(). Local only.
 * See docs/projects.md.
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
import { Piece, newId } from "@/_lib/pieces";
import { Block, makeRecutCopy } from "@/_lib/projects/recut";
import {
  Project,
  ProjectNote,
  NoteScope,
  readFileState,
  restoreVersion as restoreVersionPure,
  snapshotVersion,
} from "@/_lib/projects/model";
import { deleteBlob, getProject, putBlob } from "@/_lib/projects/db";
import {
  PROJECT_CHANGED_EVENT,
  createProject,
  saveProject,
} from "@/_lib/projects/actions";
import { downscalePhoto } from "@/_lib/projects/media";
import {
  CHALK_SETTINGS_KEY,
  ChalkSettings,
  defaultChalkSettings,
  parseChalkSettings,
} from "@/_lib/projects/chalk";
import {
  DismissedMap,
  WARNING_DISMISSED_PREFIX,
  WARNING_SETTINGS_KEY,
  WarningCode,
  dismiss,
  parseDismissed,
} from "@/_lib/projects/warnings";

export interface WarningSettings {
  layers: "single" | "double";
  enabled: boolean;
}

export interface RecutState {
  /** Id of the temporary re-cut copy in the pieces. */
  copyId: string | null;
  block: Block | null;
}

export interface ProjectContextType {
  project: Project | null;
  /** Session start (ms): cuts after this are "this session". */
  sessionStart: number;
  update: (f: (p: Project) => Project) => void;
  createFromCurrentFile: () => Promise<void>;
  openFile: (fileId: string) => void;
  chalk: ChalkSettings;
  setChalk: (c: Partial<ChalkSettings>) => void;
  warningSettings: WarningSettings;
  setWarningSettings: (s: Partial<WarningSettings>) => void;
  dismissed: DismissedMap;
  dismissWarning: (pieceId: string, code: WarningCode) => void;
  recut: RecutState;
  startRecut: (
    piece: Piece,
    opts?: { block?: { w: number; h: number } },
  ) => void;
  finishRecut: (log: boolean) => void;
  addNote: (scope: NoteScope, text: string, photos: File[]) => Promise<void>;
  deleteNote: (note: ProjectNote) => Promise<void>;
  saveVersion: (name: string) => Promise<void>;
  restoreVersion: (id: string) => Promise<void>;
  deleteVersion: (id: string) => void;
}

const ProjectContext = createContext<ProjectContextType | null>(null);

export function useProject(): ProjectContextType {
  const c = useContext(ProjectContext);
  if (!c) throw new Error("useProject must be used inside <ProjectProvider>");
  return c;
}
export function useOptionalProject(): ProjectContextType | null {
  return useContext(ProjectContext);
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function ProjectProvider({
  children,
  projectId,
  file,
  onOpenFile,
  onProjectCreated,
}: {
  children: ReactNode;
  projectId: string | null;
  file: File | null;
  onOpenFile: (file: File, fileId: string) => void;
  onProjectCreated: (id: string) => void;
}) {
  const pieces = usePieces();
  const [project, setProject] = useState<Project | null>(null);
  const [sessionStart] = useState(() => Date.now());
  const [chalk, setChalkState] = useState<ChalkSettings>(defaultChalkSettings);
  const [warningSettings, setWarningState] = useState<WarningSettings>({
    layers: "single",
    enabled: true,
  });
  const [dismissed, setDismissed] = useState<DismissedMap>({});
  const [recut, setRecut] = useState<RecutState>({ copyId: null, block: null });
  const piecesRef = useRef(pieces);
  piecesRef.current = pieces;
  const projectRef = useRef(project);
  projectRef.current = project;

  useEffect(() => {
    setChalkState(parseChalkSettings(localStorage.getItem(CHALK_SETTINGS_KEY)));
    try {
      const w = JSON.parse(localStorage.getItem(WARNING_SETTINGS_KEY) ?? "{}");
      setWarningState({
        layers: w.layers === "double" ? "double" : "single",
        enabled: w.enabled !== false,
      });
    } catch {}
  }, []);

  // Load the project record.
  useEffect(() => {
    if (!projectId) {
      setProject(null);
      return;
    }
    let cancelled = false;
    const load = () =>
      getProject(projectId).then((p) => {
        if (!cancelled) setProject(p);
      });
    load();
    window.addEventListener(PROJECT_CHANGED_EVENT, load);
    return () => {
      cancelled = true;
      window.removeEventListener(PROJECT_CHANGED_EVENT, load);
    };
  }, [projectId]);

  // Dismissed warnings are per file.
  useEffect(() => {
    setDismissed(
      parseDismissed(
        localStorage.getItem(WARNING_DISMISSED_PREFIX + pieces.fileName),
      ),
    );
  }, [pieces.fileName]);

  // Remember when the project was opened.
  const openedFor = useRef<string | null>(null);
  useEffect(() => {
    if (project && openedFor.current !== project.id) {
      openedFor.current = project.id;
      saveProject({ ...project, lastOpenedAt: Date.now() }).catch(() => {});
    }
  }, [project]);

  const update = useCallback((f: (p: Project) => Project) => {
    const cur = projectRef.current;
    if (!cur) return;
    const next = f(cur);
    projectRef.current = next;
    setProject(next);
    saveProject(next).catch((e) => console.error("Could not save project", e));
  }, []);

  const createFromCurrentFile = useCallback(async () => {
    if (!file) return;
    const p = await createProject("", [file], true);
    onProjectCreated(p.id);
  }, [file, onProjectCreated]);

  const openFile = useCallback(
    (fileId: string) => {
      const p = projectRef.current;
      const pf = p?.files.find((f) => f.id === fileId);
      if (!p || !pf) return;
      import("@/_lib/projects/actions").then(async (a) => {
        const f = await a.loadFile(p, fileId);
        if (f) {
          update((x) => ({ ...x, activeFileId: fileId }));
          onOpenFile(f, fileId);
        }
      });
    },
    [onOpenFile, update],
  );

  const setChalk = useCallback((c: Partial<ChalkSettings>) => {
    setChalkState((old) => {
      const next = { ...old, ...c };
      localStorage.setItem(CHALK_SETTINGS_KEY, JSON.stringify(next));
      return next;
    });
  }, []);
  const setWarningSettings = useCallback((c: Partial<WarningSettings>) => {
    setWarningState((old) => {
      const next = { ...old, ...c };
      localStorage.setItem(WARNING_SETTINGS_KEY, JSON.stringify(next));
      return next;
    });
  }, []);
  const dismissWarning = useCallback((pieceId: string, code: WarningCode) => {
    setDismissed((old) => {
      const next = dismiss(old, pieceId, code);
      localStorage.setItem(
        WARNING_DISMISSED_PREFIX + piecesRef.current.fileName,
        JSON.stringify(next),
      );
      return next;
    });
  }, []);

  // ---- re-cut (AFT-03 / AFT-04)
  const startRecut = useCallback(
    (piece: Piece, opts?: { block?: { w: number; h: number } }) => {
      const pc = piecesRef.current;
      // One re-cut at a time: drop earlier copies.
      for (const p of pc.pieces) if (p.recutOf) pc.removePiece(p.id);
      const copy = makeRecutCopy(
        piece,
        `${piece.name || piece.number} (re-cut)`,
      );
      pc.addPiece(copy, true);
      setRecut({
        copyId: copy.id,
        block: opts?.block
          ? {
              widthMm: opts.block.w,
              heightMm: opts.block.h,
              center: pc.gridCenter,
            }
          : null,
      });
    },
    [],
  );

  // Bring the fresh copy to the centre once it exists (user asked for it).
  const centred = useRef<string | null>(null);
  useEffect(() => {
    if (!recut.copyId || centred.current === recut.copyId) return;
    if (pieces.pieces.some((p) => p.id === recut.copyId)) {
      centred.current = recut.copyId;
      pieces.bringToCenter(recut.copyId);
    }
  }, [recut.copyId, pieces]);

  const finishRecut = useCallback(
    (log: boolean) => {
      const pc = piecesRef.current;
      const copy = pc.pieces.find((p) => p.id === recut.copyId);
      for (const p of pc.pieces) if (p.recutOf) pc.removePiece(p.id);
      if (log && copy) {
        update((p) => ({
          ...p,
          recuts: [
            ...p.recuts,
            {
              id: newId(),
              at: Date.now(),
              pieceName: copy.name,
              fromVersion: null,
            },
          ],
        }));
      }
      setRecut({ copyId: null, block: null });
    },
    [recut.copyId, update],
  );

  // ---- notes
  const addNote = useCallback(
    async (scope: NoteScope, text: string, photos: File[]) => {
      const ids: string[] = [];
      for (const f of photos) {
        const id = newId();
        await putBlob(id, await downscalePhoto(f), f.name);
        ids.push(id);
      }
      update((p) => {
        if (!text.trim() && ids.length === 0) return p;
        return {
          ...p,
          notes: [
            ...p.notes,
            {
              id: newId(),
              scope,
              text: text.trim(),
              photoIds: ids,
              createdAt: Date.now(),
            },
          ],
        };
      });
    },
    [update],
  );
  const deleteNote = useCallback(
    async (note: ProjectNote) => {
      for (const id of note.photoIds) await deleteBlob(id);
      update((p) => ({ ...p, notes: p.notes.filter((n) => n.id !== note.id) }));
    },
    [update],
  );

  // ---- versions (PRJ-05)
  const saveVersion = useCallback(
    async (name: string) => {
      await sleep(350); // let a pending pieces save land first
      update((p) => ({
        ...p,
        versions: [...p.versions, snapshotVersion(p, localStorage, name)],
      }));
    },
    [update],
  );
  const restoreVersion = useCallback(async (id: string) => {
    const p = projectRef.current;
    if (!p) return;
    await sleep(350);
    const next = restoreVersionPure(p, id, localStorage, "Before restore");
    projectRef.current = next;
    await saveProject(next);
    // Reload the page state (stitching, transform, layers, pieces).
    window.location.reload();
  }, []);
  const deleteVersion = useCallback(
    (id: string) =>
      update((p) => ({
        ...p,
        versions: p.versions.filter((v) => v.id !== id),
      })),
    [update],
  );

  const value = useMemo<ProjectContextType>(
    () => ({
      project,
      sessionStart,
      update,
      createFromCurrentFile,
      openFile,
      chalk,
      setChalk,
      warningSettings,
      setWarningSettings,
      dismissed,
      dismissWarning,
      recut,
      startRecut,
      finishRecut,
      addNote,
      deleteNote,
      saveVersion,
      restoreVersion,
      deleteVersion,
    }),
    [
      project,
      sessionStart,
      update,
      createFromCurrentFile,
      openFile,
      chalk,
      setChalk,
      warningSettings,
      setWarningSettings,
      dismissed,
      dismissWarning,
      recut,
      startRecut,
      finishRecut,
      addNote,
      deleteNote,
      saveVersion,
      restoreVersion,
      deleteVersion,
    ],
  );

  return (
    <ProjectContext.Provider value={value}>{children}</ProjectContext.Provider>
  );
}

export { readFileState };
