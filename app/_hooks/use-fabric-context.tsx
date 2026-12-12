"use client";

import Matrix from "ml-matrix";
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
import { Line } from "@/_lib/interfaces/line";
import { Point } from "@/_lib/point";
import {
  useTransformContext,
  useTransformerContext,
} from "@/_hooks/use-transform-context";
import { rectCorners, transformLine, transformPoints } from "@/_lib/geometry";
import { getPtDensity } from "@/_lib/unit";
import { fitEdge, alignParallelToEdge } from "@/_lib/fabric-edge";
import { RigidSolution, solveRigidTransform } from "@/_lib/rigid-transform";
import {
  FabricDirection,
  advanceMatrix,
  matrixFromArray,
  matrixToArray,
  sectionCount,
} from "@/_lib/fabric-advance";
import { LengthFormat, defaultLengthFormat } from "@/_lib/length-format";
import {
  ReferenceGuides,
  getDefaultReferenceGuides,
} from "@/_lib/reference-guides";

/** What a tap on the projection does. */
export enum FabricMode {
  None = "none",
  /** Tap points along the fabric edge (selvage/fold). */
  Edge = "edge",
  /** Tap reference marks that will move with the fabric. */
  Refs = "refs",
  /** Drag crosshairs onto the marks after moving the fabric. */
  Register = "register",
}

export enum MinimapCorner {
  TopLeft = "topLeft",
  TopRight = "topRight",
  BottomLeft = "bottomLeft",
  BottomRight = "bottomRight",
}

/** Per-file fabric state, saved to localStorage as `fabricSession:${fileName}`. */
export interface FabricSession {
  /** Fabric edge in mat space. */
  edge: Line | null;
  /** Largest distance of a marked edge point from the fitted straight edge. */
  edgeDeviation: number;
  /** Reference marks in pattern space (they move with the pattern). */
  refs: Point[];
  /** Rigid moves applied after each section, flattened 3x3 matrices. */
  history: number[][];
  /** Advance distance in true-scale CSS px, null if not entered. */
  advanceDistance: number | null;
  advanceDirection: FabricDirection;
  /** Grainline to edge offset in CSS px, null to keep the current distance. */
  grainOffset: number | null;
}

export interface ProjectionAidSettings {
  lengthFormat: LengthFormat | null;
  minimapCorner: MinimapCorner;
  guides: ReferenceGuides;
}

export interface RegistrationResult {
  rms: number;
  max: number;
  angleDeg: number;
  distance: number;
  points: number;
}

export function getDefaultFabricSession(): FabricSession {
  return {
    edge: null,
    edgeDeviation: 0,
    refs: [],
    history: [],
    advanceDistance: null,
    advanceDirection: FabricDirection.Down,
    grainOffset: null,
  };
}

function getDefaultAidSettings(): ProjectionAidSettings {
  return {
    lengthFormat: null,
    minimapCorner: MinimapCorner.BottomRight,
    guides: getDefaultReferenceGuides(),
  };
}

export type FabricError = "edgePointsTooClose" | "registrationFailed";

export interface FabricContextType {
  session: FabricSession;
  mode: FabricMode;
  /** True while zoomed out or magnifying: fabric tools are paused. */
  paused: boolean;
  edgeDraft: Point[];
  targets: Point[];
  /** Grainline in pattern space: the selected line tool line, or the last selected one. */
  grainline: Line | null;
  lineCount: number;
  lastRegistration: RegistrationResult | null;
  error: FabricError | null;
  countRegistrationAsSection: boolean;
  setCountRegistrationAsSection: (v: boolean) => void;

  // environment
  matWidth: number;
  matHeight: number;
  unitOfMeasure: string;
  calibrationTransform: Matrix;
  perspective: Matrix;
  layoutWidth: number;
  layoutHeight: number;
  section: number;
  sections: number | null;

  settings: ProjectionAidSettings;
  lengthFormat: LengthFormat;
  setLengthFormat: (f: LengthFormat) => void;
  setMinimapCorner: (c: MinimapCorner) => void;
  setGuides: (g: ReferenceGuides) => void;

  setLineInfo: (lines: Line[], selectedLine: number) => void;
  setMode: (mode: FabricMode) => void;
  addEdgePoint: (mat: Point) => void;
  finishEdge: () => void;
  clearEdge: () => void;
  addRef: (pattern: Point) => void;
  removeLastPoint: () => void;
  clearRefs: () => void;
  startRegister: () => void;
  setTarget: (index: number, mat: Point) => void;
  applyRegistration: () => void;
  setAdvanceDistance: (px: number | null) => void;
  setAdvanceDirection: (d: FabricDirection) => void;
  advance: () => void;
  undoAdvance: () => void;
  resetSections: () => void;
  setGrainOffset: (px: number | null) => void;
  alignGrainToEdge: () => void;
}

const noop = () => {};

const FabricContext = createContext<FabricContextType | null>(null);

export function useFabricContext(): FabricContextType | null {
  return useContext(FabricContext);
}

/** Lets the line tool report its lines without depending on the provider. */
export function useReportLines(lines: Line[], selectedLine: number) {
  const ctx = useContext(FabricContext);
  const setLineInfo = ctx?.setLineInfo ?? noop;
  useEffect(() => {
    setLineInfo(lines, selectedLine);
  }, [lines, selectedLine, setLineInfo]);
}

function readJson<T>(key: string): Partial<T> | null {
  try {
    const s = localStorage.getItem(key);
    return s ? (JSON.parse(s) as Partial<T>) : null;
  } catch (e) {
    return null;
  }
}

export function FabricProvider({
  children,
  fileName,
  width,
  height,
  unitOfMeasure,
  calibrationTransform,
  perspective,
  layoutWidth,
  layoutHeight,
  paused,
}: {
  children: ReactNode;
  fileName: string;
  /** Calibration grid width in the unit of measure. */
  width: number;
  height: number;
  unitOfMeasure: string;
  calibrationTransform: Matrix;
  perspective: Matrix;
  layoutWidth: number;
  layoutHeight: number;
  paused: boolean;
}) {
  const transform = useTransformContext();
  const transformer = useTransformerContext();

  const [session, setSession] = useState<FabricSession>(
    getDefaultFabricSession(),
  );
  const [settings, setSettings] = useState<ProjectionAidSettings>(
    getDefaultAidSettings(),
  );
  const [mode, setModeState] = useState<FabricMode>(FabricMode.None);
  const [edgeDraft, setEdgeDraft] = useState<Point[]>([]);
  const [targets, setTargets] = useState<Point[]>([]);
  const [lines, setLines] = useState<Line[]>([]);
  const [grainIndex, setGrainIndex] = useState<number>(-1);
  const [lastRegistration, setLastRegistration] =
    useState<RegistrationResult | null>(null);
  const [error, setError] = useState<FabricError | null>(null);
  const [countRegistrationAsSection, setCountRegistrationAsSection] =
    useState(true);
  const loadedKey = useRef<string | null>(null);

  const sessionKey = `fabricSession:${fileName}`;

  // Load per-file session.
  useEffect(() => {
    const saved = readJson<FabricSession>(sessionKey);
    setSession({ ...getDefaultFabricSession(), ...(saved ?? {}) });
    setModeState(FabricMode.None);
    setEdgeDraft([]);
    setTargets([]);
    setLastRegistration(null);
    setError(null);
    loadedKey.current = sessionKey;
  }, [sessionKey]);

  // Save per-file session.
  useEffect(() => {
    if (loadedKey.current === sessionKey) {
      localStorage.setItem(sessionKey, JSON.stringify(session));
    }
  }, [session, sessionKey]);

  // Global settings.
  useEffect(() => {
    const saved = readJson<ProjectionAidSettings>("projectionAids");
    if (saved) {
      const defaults = getDefaultAidSettings();
      setSettings({
        ...defaults,
        ...saved,
        guides: { ...defaults.guides, ...(saved.guides ?? {}) },
      });
    }
  }, []);

  const updateSettings = useCallback((s: ProjectionAidSettings) => {
    setSettings(s);
    localStorage.setItem("projectionAids", JSON.stringify(s));
  }, []);

  const ptDensity = getPtDensity(unitOfMeasure);
  const matWidth = width * ptDensity;
  const matHeight = height * ptDensity;

  const setLineInfo = useCallback((l: Line[], selected: number) => {
    setLines(l);
    if (selected >= 0) {
      setGrainIndex(selected);
    }
  }, []);

  const grainline = useMemo(() => {
    if (grainIndex >= 0 && grainIndex < lines.length) {
      return lines[grainIndex];
    }
    return lines.length === 1 ? lines[0] : null;
  }, [lines, grainIndex]);

  const applyMove = useCallback(
    (m: Matrix, record: boolean, fabricMoved = true) => {
      transformer.setLocalTransform(m.mmul(transform));
      setSession((s) => ({
        ...s,
        // The edge belongs to the fabric: it only moves when the fabric moved.
        edge: s.edge && fabricMoved ? transformLine(s.edge, m) : s.edge,
        history: record ? [...s.history, matrixToArray(m)] : s.history,
      }));
    },
    [transform, transformer],
  );

  const setMode = useCallback(
    (m: FabricMode) => {
      setError(null);
      setEdgeDraft([]);
      if (m === FabricMode.Register) {
        setTargets(transformPoints(session.refs, transform));
      }
      setModeState(m);
    },
    [session.refs, transform],
  );

  const sections = useMemo(() => {
    if (session.advanceDistance === null) return null;
    const corners = transformPoints(
      rectCorners(layoutWidth, layoutHeight),
      transform,
    );
    return sectionCount(
      corners,
      matWidth,
      matHeight,
      session.advanceDirection,
      session.advanceDistance,
    );
  }, [
    session.advanceDistance,
    session.advanceDirection,
    layoutWidth,
    layoutHeight,
    transform,
    matWidth,
    matHeight,
  ]);

  const value: FabricContextType = {
    session,
    mode: paused ? FabricMode.None : mode,
    paused,
    edgeDraft,
    targets,
    grainline,
    lineCount: lines.length,
    lastRegistration,
    error,
    countRegistrationAsSection,
    setCountRegistrationAsSection,
    matWidth,
    matHeight,
    unitOfMeasure,
    calibrationTransform,
    perspective,
    layoutWidth,
    layoutHeight,
    section: session.history.length + 1,
    sections,
    settings,
    lengthFormat: settings.lengthFormat ?? defaultLengthFormat(unitOfMeasure),
    setLengthFormat: (lengthFormat) =>
      updateSettings({ ...settings, lengthFormat }),
    setMinimapCorner: (minimapCorner) =>
      updateSettings({ ...settings, minimapCorner }),
    setGuides: (guides) => updateSettings({ ...settings, guides }),
    setLineInfo,
    setMode,
    addEdgePoint: (p) => setEdgeDraft((d) => [...d, p]),
    finishEdge: () => {
      try {
        const fitted = fitEdge(edgeDraft);
        setSession((s) => ({
          ...s,
          edge: fitted.line,
          edgeDeviation: fitted.maxDeviation,
        }));
        setEdgeDraft([]);
        setModeState(FabricMode.None);
        setError(null);
      } catch (e) {
        setError("edgePointsTooClose");
      }
    },
    clearEdge: () =>
      setSession((s) => ({ ...s, edge: null, edgeDeviation: 0 })),
    addRef: (p) => setSession((s) => ({ ...s, refs: [...s.refs, p] })),
    removeLastPoint: () => {
      if (mode === FabricMode.Edge) {
        setEdgeDraft((d) => d.slice(0, -1));
      } else if (mode === FabricMode.Refs) {
        setSession((s) => ({ ...s, refs: s.refs.slice(0, -1) }));
      }
    },
    clearRefs: () => {
      setSession((s) => ({ ...s, refs: [] }));
      setLastRegistration(null);
    },
    startRegister: () => setMode(FabricMode.Register),
    setTarget: (i, p) => setTargets((t) => t.toSpliced(i, 1, p)),
    applyRegistration: () => {
      if (paused) return;
      const src = transformPoints(session.refs, transform);
      let solution: RigidSolution;
      try {
        solution = solveRigidTransform(src, targets);
      } catch (e) {
        setError("registrationFailed");
        return;
      }
      applyMove(solution.matrix, countRegistrationAsSection);
      setLastRegistration({
        rms: solution.rms,
        max: solution.max,
        angleDeg: (solution.angle * 180) / Math.PI,
        distance: Math.hypot(solution.translation.x, solution.translation.y),
        points: src.length,
      });
      setModeState(FabricMode.None);
      setError(null);
    },
    setAdvanceDistance: (advanceDistance) =>
      setSession((s) => ({ ...s, advanceDistance })),
    setAdvanceDirection: (advanceDirection) =>
      setSession((s) => ({ ...s, advanceDirection })),
    advance: () => {
      if (paused || !session.advanceDistance) return;
      applyMove(
        advanceMatrix(session.advanceDirection, session.advanceDistance),
        true,
      );
    },
    undoAdvance: () => {
      if (paused || session.history.length === 0) return;
      const last = matrixFromArray(session.history[session.history.length - 1]);
      const inv = inverseRigid(last);
      transformer.setLocalTransform(inv.mmul(transform));
      setSession((s) => ({
        ...s,
        edge: s.edge ? transformLine(s.edge, inv) : null,
        history: s.history.slice(0, -1),
      }));
    },
    resetSections: () => setSession((s) => ({ ...s, history: [] })),
    setGrainOffset: (grainOffset) => setSession((s) => ({ ...s, grainOffset })),
    alignGrainToEdge: () => {
      if (paused || !session.edge || !grainline) return;
      const matGrain = transformLine(grainline, transform);
      applyMove(
        alignParallelToEdge(matGrain, session.edge, session.grainOffset),
        false,
        false,
      );
    },
  };

  return (
    <FabricContext.Provider value={value}>{children}</FabricContext.Provider>
  );
}

function inverseRigid(m: Matrix): Matrix {
  // Rigid: inverse rotation is the transpose; translation is -R^T t.
  const a = m.get(0, 0);
  const b = m.get(0, 1);
  const c = m.get(1, 0);
  const d = m.get(1, 1);
  const tx = m.get(0, 2);
  const ty = m.get(1, 2);
  return new Matrix([
    [a, c, -(a * tx + c * ty)],
    [b, d, -(b * tx + d * ty)],
    [0, 0, 1],
  ]);
}
