import { calibrationContextKey } from "@/_lib/multi-projector";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import CalibrationContext from "@/_lib/calibration-context";
import {
  CalibrationProfile,
  LiveCalibration,
  PROFILES_STORAGE_KEY,
  ProfileStore,
  ReferenceMark,
  addProfile,
  createStoreFromLive,
  deleteProfile,
  duplicateProfile,
  exportProfiles,
  getActiveProfile,
  getProfile,
  importProfiles,
  ImportResult,
  markVerified,
  parseStore,
  renameProfile,
  serializeStore,
  setActiveProfile,
  syncActiveProfile,
  updateReferenceMarks,
  updateThickness,
} from "@/_lib/calibration-profiles";
import {
  ThicknessSettings,
  getDefaultThicknessSettings,
} from "@/_lib/calibration-corrections";

export { WIZARD_STORAGE_KEY } from "@/_lib/calibration-guide";
import { WIZARD_STORAGE_KEY } from "@/_lib/calibration-guide";

export type CalibrationPanel =
  | "profiles"
  | "thickness"
  | "marks"
  | "drift"
  | "verify"
  | "wizard"
  | null;

export type VerifyReason = "switch" | "manual";

function readCalibrationContext(): CalibrationContext | null {
  try {
    const s = localStorage.getItem(calibrationContextKey());
    return s ? (JSON.parse(s) as CalibrationContext) : null;
  } catch (e) {
    return null;
  }
}

/**
 * Owns the calibration profile store and which calibration tool panel is open.
 * The page passes in the live calibration and a function that loads a profile
 * into the live state.
 */
export default function useCalibrationTools({
  live,
  ready,
  isCalibrating,
  applyProfile,
}: {
  /** Live calibration without the calibration context (read from storage). */
  live: Omit<LiveCalibration, "calibrationContext">;
  /** True once the page has loaded the live calibration from storage. */
  ready: boolean;
  isCalibrating: boolean;
  applyProfile: (profile: CalibrationProfile) => void;
}) {
  const [store, setStore] = useState<ProfileStore | null>(null);
  const [panel, setPanel] = useState<CalibrationPanel>(null);
  const [verifyReason, setVerifyReason] = useState<VerifyReason>("manual");
  const firstVisit = useRef<boolean | null>(null);

  // Remember whether this is a first visit before anything is written.
  useEffect(() => {
    firstVisit.current =
      localStorage.getItem("points") === null &&
      localStorage.getItem(WIZARD_STORAGE_KEY) === null;
  }, []);

  // Load (or create) the store once the live calibration is ready, then keep
  // the active profile in sync with the live calibration.
  const { points, width, height, unitOfMeasure, displaySettings } = live;
  useEffect(() => {
    if (!ready || points.length !== 4) {
      return;
    }
    const liveNow: LiveCalibration = {
      points,
      width,
      height,
      unitOfMeasure,
      displaySettings,
      calibrationContext: readCalibrationContext(),
    };
    setStore((current) => {
      const base =
        current ??
        parseStore(localStorage.getItem(PROFILES_STORAGE_KEY)) ??
        createStoreFromLive(liveNow, Date.now());
      return syncActiveProfile(base, liveNow, Date.now());
    });
  }, [
    ready,
    points,
    width,
    height,
    unitOfMeasure,
    displaySettings,
    isCalibrating, // the calibration context is saved when projecting starts
  ]);

  useEffect(() => {
    if (store) {
      localStorage.setItem(PROFILES_STORAGE_KEY, serializeStore(store));
    }
  }, [store]);

  // Show the guided calibration on the very first visit, only while calibrating.
  useEffect(() => {
    if (ready && isCalibrating && firstVisit.current) {
      firstVisit.current = false;
      setPanel("wizard");
    }
  }, [ready, isCalibrating]);

  // Never leave the wizard or profile dialogs up over a projected pattern.
  useEffect(() => {
    if (!isCalibrating) {
      setPanel((p) =>
        p === "wizard" || p === "profiles" || p === "marks" || p === "verify"
          ? null
          : p,
      );
    }
  }, [isCalibrating]);

  const active = store ? getActiveProfile(store) : null;

  const update = useCallback((fn: (s: ProfileStore) => ProfileStore) => {
    setStore((s) => (s ? fn(s) : s));
  }, []);

  const switchProfile = useCallback(
    (id: string) => {
      if (!store || id === store.activeId) {
        return;
      }
      const target = getProfile(store, id);
      if (!target) {
        return;
      }
      setStore(setActiveProfile(store, id));
      applyProfile(target);
      // Never silently assume the setup still matches: ask for a quick check.
      setVerifyReason("switch");
      setPanel("verify");
    },
    [store, applyProfile],
  );

  const actions = useMemo(
    () => ({
      open: (p: CalibrationPanel) => {
        if (p === "verify") setVerifyReason("manual");
        setPanel(p);
      },
      close: () => setPanel(null),
      finishWizard: (result: "done" | "skipped") => {
        localStorage.setItem(WIZARD_STORAGE_KEY, result);
        setPanel(null);
      },
      addProfile: (name: string) =>
        update((s) =>
          addProfile(
            s,
            name,
            {
              points,
              width,
              height,
              unitOfMeasure,
              displaySettings,
              calibrationContext: readCalibrationContext(),
            },
            Date.now(),
          ),
        ),
      renameProfile: (id: string, name: string) =>
        update((s) => renameProfile(s, id, name, Date.now())),
      duplicateProfile: (id: string, suffix: string) =>
        update((s) => duplicateProfile(s, id, suffix, Date.now())),
      deleteProfile: (id: string) => {
        if (!store) return;
        const next = deleteProfile(store, id);
        if (next.activeId !== store.activeId) {
          applyProfile(getActiveProfile(next));
          setVerifyReason("switch");
          setPanel("verify");
        }
        setStore(next);
      },
      exportJson: () => (store ? exportProfiles(store, null, Date.now()) : ""),
      importJson: (json: string): ImportResult | null => {
        if (!store) return null;
        const result = importProfiles(store, json, Date.now());
        setStore(result.store);
        return result;
      },
      setThickness: (t: ThicknessSettings) =>
        update((s) => updateThickness(s, s.activeId, t, Date.now())),
      setMarks: (marks: ReferenceMark[]) =>
        update((s) => updateReferenceMarks(s, s.activeId, marks, Date.now())),
      markVerified: () =>
        update((s) => markVerified(s, s.activeId, Date.now())),
    }),
    [
      update,
      store,
      applyProfile,
      points,
      width,
      height,
      unitOfMeasure,
      displaySettings,
    ],
  );

  // Stable defaults: a new object each render would change the calibration
  // transform callback every render and loop (Maximum update depth).
  const activeThickness = active?.thickness;
  const thickness = useMemo(
    () => activeThickness ?? getDefaultThicknessSettings(unitOfMeasure),
    [activeThickness, unitOfMeasure],
  );
  const activeMarks = active?.referenceMarks;
  const referenceMarks = useMemo(() => activeMarks ?? [], [activeMarks]);

  return {
    store,
    active,
    panel,
    verifyReason,
    thickness,
    referenceMarks,
    switchProfile,
    ...actions,
  };
}

export type CalibrationTools = ReturnType<typeof useCalibrationTools>;
