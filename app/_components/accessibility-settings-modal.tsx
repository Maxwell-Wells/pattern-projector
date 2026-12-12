import { useTranslations } from "next-intl";
import { useEffect, useId, useState } from "react";
import Modal from "@/_components/modal/modal";
import { ModalTitle } from "@/_components/modal/modal-title";
import ModalContent from "@/_components/modal/modal-content";
import { ModalActions } from "@/_components/modal/modal-actions";
import { Button } from "@/_components/buttons/button";
import {
  AccessibilitySettings,
  MENU_AUTO_HIDE_OPTIONS,
} from "@/_lib/accessibility-settings";
import {
  MAX_REACH_DEPTH_CM,
  MIN_REACH_DEPTH_CM,
  REACH_EDGES,
  ReachEdge,
  ReachZoneSettings,
  cmToUnit,
  unitToCm,
} from "@/_lib/reach-zone";
import { CM } from "@/_lib/unit";

const fieldClass =
  "p-2 bg-gray-50 border border-gray-500 text-gray-900 text-sm rounded-lg focus:ring-4 focus:outline-none focus:ring-blue-300";
const checkboxClass = "a11y-checkbox w-4 h-4 accent-purple-600 shrink-0";

/**
 * Settings for ACC-03 (limited reach), ACC-04 and ACC-05 (comfort).
 * Changes apply immediately; nothing moves the projection.
 */
export default function AccessibilitySettingsModal({
  open,
  setOpen,
  settings,
  setSettings,
  unitOfMeasure,
  gridWidth,
  gridHeight,
}: {
  open: boolean;
  setOpen: (open: boolean) => void;
  settings: AccessibilitySettings;
  setSettings: (s: AccessibilitySettings) => void;
  unitOfMeasure: string;
  /** Calibration grid size in unitOfMeasure */
  gridWidth: number;
  gridHeight: number;
}) {
  const t = useTranslations("Accessibility");
  const id = useId().replace(/:/g, "");
  const [systemReducesMotion, setSystemReducesMotion] = useState(false);
  const unitLabel = unitOfMeasure === CM ? "cm" : "in";
  const reach = settings.reach;
  const depthInUnit = cmToUnit(reach.depthCm, unitOfMeasure);
  const [depthInput, setDepthInput] = useState(formatDepth(depthInUnit));

  useEffect(() => {
    setDepthInput(formatDepth(cmToUnit(reach.depthCm, unitOfMeasure)));
  }, [reach.depthCm, unitOfMeasure, open]);

  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    setSystemReducesMotion(query.matches);
    const listener = (e: MediaQueryListEvent) =>
      setSystemReducesMotion(e.matches);
    query.addEventListener?.("change", listener);
    return () => query.removeEventListener?.("change", listener);
  }, []);

  function update(partial: Partial<AccessibilitySettings>) {
    setSettings({ ...settings, ...partial });
  }

  function updateReach(partial: Partial<ReachZoneSettings>) {
    update({ reach: { ...reach, ...partial } });
  }

  function handleDepthChange(value: string) {
    setDepthInput(value);
    const n = Number(value);
    if (Number.isFinite(n) && n > 0) {
      const cm = unitToCm(n, unitOfMeasure);
      if (cm >= MIN_REACH_DEPTH_CM && cm <= MAX_REACH_DEPTH_CM) {
        updateReach({ depthCm: cm });
      }
    }
  }

  const edgeLabels: Record<ReachEdge, string> = {
    bottom: t("reachEdgeBottom"),
    top: t("reachEdgeTop"),
    left: t("reachEdgeLeft"),
    right: t("reachEdgeRight"),
  };
  const gridDepth =
    reach.edge === "left" || reach.edge === "right" ? gridWidth : gridHeight;
  const clamped = reach.enabled && depthInUnit >= gridDepth;

  return (
    <Modal open={open} onClose={() => setOpen(false)}>
      <ModalContent>
        <ModalTitle>{t("settings")}</ModalTitle>
        <div className="flex flex-col gap-3 px-4 pt-2 text-sm text-gray-900">
          <h4 className="font-semibold text-gray-700">{t("menusSection")}</h4>
          <label className="flex items-start gap-2">
            <input
              type="checkbox"
              className={`${checkboxClass} mt-0.5`}
              checked={settings.reduceMotion}
              onChange={(e) => update({ reduceMotion: e.target.checked })}
              aria-describedby={`${id}-motion-help`}
            />
            <span>{t("reduceMotion")}</span>
          </label>
          <p id={`${id}-motion-help`} className="text-gray-700 -mt-2 ml-6">
            {t("reduceMotionHelp")}
            {systemReducesMotion ? ` ${t("systemReducesMotion")}` : ""}
          </p>
          <div className="flex flex-col gap-1">
            <label htmlFor={`${id}-autohide`}>{t("menuAutoHide")}</label>
            <select
              id={`${id}-autohide`}
              className={fieldClass}
              value={settings.menuAutoHideSeconds}
              onChange={(e) =>
                update({ menuAutoHideSeconds: Number(e.target.value) })
              }
            >
              {MENU_AUTO_HIDE_OPTIONS.map((s) => (
                <option key={s} value={s}>
                  {s === 0
                    ? t("menuAutoHideOff")
                    : t("menuAutoHideSeconds", { seconds: s })}
                </option>
              ))}
            </select>
          </div>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              className={checkboxClass}
              checked={settings.largeTargets}
              onChange={(e) => update({ largeTargets: e.target.checked })}
            />
            <span>{t("largeTargets")}</span>
          </label>

          <h4 className="font-semibold text-gray-700 pt-2">
            {t("reachSection")}
          </h4>
          <label className="flex items-start gap-2">
            <input
              type="checkbox"
              className={`${checkboxClass} mt-0.5`}
              checked={reach.enabled}
              onChange={(e) => updateReach({ enabled: e.target.checked })}
              aria-describedby={`${id}-reach-help`}
            />
            <span>{t("reachEnabled")}</span>
          </label>
          <p id={`${id}-reach-help`} className="text-gray-700 -mt-2 ml-6">
            {t("reachHelp")}
          </p>
          <fieldset
            disabled={!reach.enabled}
            className="flex flex-col gap-3 ml-6 disabled:opacity-60"
          >
            <div className="flex flex-col gap-1">
              <label htmlFor={`${id}-edge`}>{t("reachEdge")}</label>
              <select
                id={`${id}-edge`}
                className={fieldClass}
                value={reach.edge}
                onChange={(e) =>
                  updateReach({ edge: e.target.value as ReachEdge })
                }
              >
                {REACH_EDGES.map((edge) => (
                  <option key={edge} value={edge}>
                    {edgeLabels[edge]}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor={`${id}-depth`}>
                {t("reachDepth", { unit: unitLabel })}
              </label>
              <input
                id={`${id}-depth`}
                type="number"
                inputMode="decimal"
                min={formatDepth(cmToUnit(MIN_REACH_DEPTH_CM, unitOfMeasure))}
                max={formatDepth(cmToUnit(MAX_REACH_DEPTH_CM, unitOfMeasure))}
                step="any"
                className={`${fieldClass} w-32`}
                value={depthInput}
                onChange={(e) => handleDepthChange(e.target.value)}
                onBlur={() =>
                  setDepthInput(
                    formatDepth(cmToUnit(reach.depthCm, unitOfMeasure)),
                  )
                }
                aria-describedby={clamped ? `${id}-depth-note` : undefined}
              />
              {clamped && (
                <p id={`${id}-depth-note`} className="text-gray-700">
                  {t("reachDepthClamped")}
                </p>
              )}
            </div>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                className={checkboxClass}
                checked={reach.showGuide}
                onChange={(e) => updateReach({ showGuide: e.target.checked })}
              />
              <span>{t("reachShowGuide")}</span>
            </label>
          </fieldset>
        </div>
      </ModalContent>
      <ModalActions>
        <Button onClick={() => setOpen(false)}>{t("close")}</Button>
      </ModalActions>
    </Modal>
  );
}

function formatDepth(n: number): string {
  return String(Math.round(n * 10) / 10);
}
