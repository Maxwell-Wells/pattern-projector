import { useCallback, useEffect, useState } from "react";
import {
  GUIDANCE_SETTINGS_KEY,
  GuidanceSettings,
  GuideProgress,
  WarningId,
  getDefaultGuidanceSettings,
  getDefaultGuideProgress,
  guideProgressKey,
  parseGuidanceSettings,
  parseGuideProgress,
  toggleCheck,
  clampStep,
} from "@/_lib/guidance";

/** Persistent guidance settings (guide on/off, silenced warnings). */
export function useGuidanceSettings() {
  const [settings, setSettingsState] = useState<GuidanceSettings>(
    getDefaultGuidanceSettings(),
  );
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    setSettingsState(
      parseGuidanceSettings(localStorage.getItem(GUIDANCE_SETTINGS_KEY)),
    );
    setLoaded(true);
  }, []);

  const update = useCallback(
    (fn: (s: GuidanceSettings) => GuidanceSettings) => {
      setSettingsState((prev) => {
        const next = fn(prev);
        localStorage.setItem(GUIDANCE_SETTINGS_KEY, JSON.stringify(next));
        return next;
      });
    },
    [],
  );

  const setGuideEnabled = useCallback(
    (guideEnabled: boolean | null) =>
      update((s) => ({ ...s, guideEnabled })),
    [update],
  );
  const silenceWarning = useCallback(
    (id: WarningId) =>
      update((s) =>
        s.silencedWarnings.includes(id)
          ? s
          : { ...s, silencedWarnings: [...s.silencedWarnings, id] },
      ),
    [update],
  );
  const unsilenceWarning = useCallback(
    (id: WarningId | null) =>
      update((s) => ({
        ...s,
        silencedWarnings:
          id === null ? [] : s.silencedWarnings.filter((w) => w !== id),
      })),
    [update],
  );

  return {
    settings,
    loaded,
    setGuideEnabled,
    silenceWarning,
    unsilenceWarning,
  };
}

/** Guide step and checklist, saved per file. */
export function useGuideProgress(fileName: string | null | undefined) {
  const key = guideProgressKey(fileName);
  const [progress, setProgress] = useState<GuideProgress>(
    getDefaultGuideProgress(),
  );

  useEffect(() => {
    setProgress(parseGuideProgress(localStorage.getItem(key)));
  }, [key]);

  const update = useCallback(
    (fn: (p: GuideProgress) => GuideProgress) => {
      setProgress((prev) => {
        const next = fn(prev);
        localStorage.setItem(key, JSON.stringify(next));
        return next;
      });
    },
    [key],
  );

  return {
    progress,
    goTo: (step: number) =>
      update((p) => ({ ...p, step: clampStep(step) })),
    toggle: (checkId: string) => update((p) => toggleCheck(p, checkId)),
    reset: () => update(() => getDefaultGuideProgress()),
  };
}
