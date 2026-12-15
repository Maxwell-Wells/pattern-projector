"use client";

import { Dispatch, SetStateAction, useCallback, useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/_components/buttons/button";
import { ButtonStyle } from "@/_components/theme/styles";
import { IconButton } from "@/_components/buttons/icon-button";
import CloseIcon from "@/_icons/close-icon";
import {
  GUIDE_STEP_CHECKS,
  GUIDE_STEP_IDS,
  GuideProgress,
  GuidanceSettings,
  WARNING_IDS,
  WarningId,
  checkKey,
  isStepComplete,
} from "@/_lib/guidance";
import { GlossaryTermId } from "@/_lib/glossary";
import { DisplaySettings } from "@/_lib/display-settings";
import { ToolSettings } from "@/_lib/simple-mode";
import StepIllustration from "./guide-illustrations";
import GlossaryPanel, {
  GlossaryEntryCard,
  useGlossaryEntries,
  useTermTags,
} from "./glossary-panel";

export type GuideTab = "guide" | "firstEvening" | "glossary" | "settings";

export interface GuidePanelProps {
  open: boolean;
  setOpen: (open: boolean) => void;
  tab: GuideTab;
  setTab: (tab: GuideTab) => void;
  settings: GuidanceSettings;
  setGuideEnabled: (enabled: boolean | null) => void;
  unsilenceWarning: (id: WarningId | null) => void;
  progress: GuideProgress;
  goToStep: (step: number) => void;
  toggleCheck: (key: string) => void;
  resetProgress: () => void;
  hasFile: boolean;
  isCalibrating: boolean;
  setIsCalibrating: Dispatch<SetStateAction<boolean>>;
  calibrationVerified: boolean;
  markCalibrationVerified: () => void;
  displaySettings: DisplaySettings;
  setDisplaySettings: (d: DisplaySettings) => void;
  openLayersMenu: () => void;
  startLineTool: () => void;
  toolSettings: ToolSettings;
  setToolSettings: (s: ToolSettings) => void;
}

export default function GuidePanel(props: GuidePanelProps) {
  const t = useTranslations("Guide");
  const fe = useTranslations("FirstEvening");
  const { open, setOpen, tab, setTab, settings, isCalibrating } = props;
  const [termId, setTermId] = useState<GlossaryTermId | null>(null);
  const [glossaryFocus, setGlossaryFocus] = useState<GlossaryTermId | null>(
    null,
  );
  const entries = useGlossaryEntries();
  const openTerm = useCallback((id: GlossaryTermId) => setTermId(id), []);
  const tags = useTermTags(openTerm);

  const showTab = settings.guideEnabled !== false && !isCalibrating;

  if (!open) {
    if (!showTab) return null;
    return (
      <button
        type="button"
        aria-label={t("expand")}
        title={t("expand")}
        onClick={() => setOpen(true)}
        className="pointer-events-auto fixed right-0 top-24 rounded-l-lg border-2 border-r-0 border-black dark:border-white bg-white dark:bg-black px-1 py-4 text-sm [writing-mode:vertical-rl]"
      >
        {t("panelTitle")}
      </button>
    );
  }

  const term = termId ? entries.find((e) => e.id === termId) : undefined;

  return (
    <aside
      aria-label={t("panelTitle")}
      className="pointer-events-auto fixed right-0 top-16 bottom-0 w-80 max-w-[85vw] flex flex-col bg-white dark:bg-black bg-opacity-95 dark:bg-opacity-95 border-l-2 border-t-2 border-black dark:border-white rounded-tl-lg text-black dark:text-white"
    >
      <div className="flex items-center justify-between gap-2 p-2 border-b border-gray-300 dark:border-gray-700">
        <div role="tablist" className="flex flex-wrap gap-1">
          {(
            ["guide", "firstEvening", "glossary", "settings"] as GuideTab[]
          ).map((id) => (
            <button
              key={id}
              role="tab"
              type="button"
              aria-selected={tab === id}
              onClick={() => setTab(id)}
              className={`px-2 py-1 rounded text-sm ${tab === id ? "bg-purple-600 text-white" : "hover:bg-gray-200 dark:hover:bg-gray-800"}`}
            >
              {id === "firstEvening"
                ? fe("tab")
                : t(
                    id === "guide"
                      ? "tabGuide"
                      : id === "glossary"
                        ? "tabGlossary"
                        : "tabSettings",
                  )}
            </button>
          ))}
        </div>
        <IconButton onClick={() => setOpen(false)} className="!p-1">
          <CloseIcon ariaLabel={t("collapse")} />
        </IconButton>
      </div>
      <div className="flex-1 overflow-y-auto p-3 text-sm">
        {tab === "guide" && <GuideTabContent {...props} tags={tags} />}
        {tab === "firstEvening" && <FirstEveningTab />}
        {tab === "glossary" && <GlossaryPanel focusId={glossaryFocus} />}
        {tab === "settings" && <SettingsTab {...props} />}
      </div>
      {term && tab === "guide" && (
        <div className="border-t-2 border-purple-600 p-3 max-h-[45%] overflow-y-auto bg-purple-50 dark:bg-gray-900">
          <GlossaryEntryCard entry={term} />
          <div className="flex gap-2 mt-2">
            <Button
              onClick={() => {
                setGlossaryFocus(term.id);
                setTab("glossary");
                setTermId(null);
              }}
            >
              {t("openInGlossary")}
            </Button>
            <Button onClick={() => setTermId(null)}>{t("closeTerm")}</Button>
          </div>
        </div>
      )}
    </aside>
  );
}

function GuideTabContent(
  props: GuidePanelProps & {
    tags: Record<string, (chunks: React.ReactNode) => React.ReactNode>;
  },
) {
  const t = useTranslations("Guide");
  const {
    settings,
    setGuideEnabled,
    isCalibrating,
    hasFile,
    progress,
    goToStep,
    toggleCheck,
    resetProgress,
    tags,
  } = props;
  const [done, setDone] = useState(false);

  if (settings.guideEnabled === false) {
    return <p>{t("settings.guideOffNote")}</p>;
  }
  if (isCalibrating) {
    return (
      <div className="flex flex-col gap-2">
        <p>{t("beforeCalibration")}</p>
        <a className="underline" href="/#calibration" target="_blank">
          {t("calibrationHelp")}
        </a>
      </div>
    );
  }
  if (settings.guideEnabled === null) {
    return (
      <div className="flex flex-col gap-3">
        <h2 className="font-semibold text-base">{t("offerTitle")}</h2>
        <p>{t("offerDescription")}</p>
        <Button
          style={ButtonStyle.FILLED}
          onClick={() => setGuideEnabled(true)}
        >
          {t("offerStart")}
        </Button>
        <Button onClick={() => setGuideEnabled(false)}>{t("offerNo")}</Button>
      </div>
    );
  }
  if (!hasFile) {
    return <p>{t("noFile")}</p>;
  }

  const stepIndex = progress.step;
  const stepId = GUIDE_STEP_IDS[stepIndex];
  const last = stepIndex === GUIDE_STEP_IDS.length - 1;

  if (done) {
    return (
      <div className="flex flex-col gap-3">
        <p>{t("finished")}</p>
        <Button
          onClick={() => {
            setDone(false);
            resetProgress();
          }}
        >
          {t("startOver")}
        </Button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <p className="text-xs text-gray-600 dark:text-gray-400">
        {t("stepOf", { step: stepIndex + 1, total: GUIDE_STEP_IDS.length })}
      </p>
      <ol className="flex gap-1" aria-hidden>
        {GUIDE_STEP_IDS.map((id, i) => (
          <li key={id} className="flex-1">
            <button
              type="button"
              tabIndex={-1}
              onClick={() => goToStep(i)}
              className={`h-2 w-full rounded ${i === stepIndex ? "bg-purple-600" : isStepComplete(progress, id) ? "bg-green-600" : "bg-gray-300 dark:bg-gray-700"}`}
            />
          </li>
        ))}
      </ol>
      <h2 className="font-semibold text-base">{t(`steps.${stepId}.title`)}</h2>
      <StepIllustration step={stepId} label={t(`steps.${stepId}.title`)} />
      <p>{t.rich(`steps.${stepId}.body`, tags as any)}</p>
      <p className="text-xs text-gray-600 dark:text-gray-400">
        {t("termHint")}
      </p>
      <StepActions {...props} stepId={stepId} />
      <ul className="flex flex-col gap-1">
        {GUIDE_STEP_CHECKS[stepId].map((c) => {
          const key = checkKey(stepId, c);
          return (
            <li key={key}>
              <label className="flex gap-2 items-start cursor-pointer">
                <input
                  type="checkbox"
                  className="mt-1"
                  checked={progress.checked.includes(key)}
                  onChange={() => toggleCheck(key)}
                />
                <span>{t(`steps.${stepId}.checks.${c}` as any)}</span>
              </label>
            </li>
          );
        })}
      </ul>
      <div className="flex gap-2 justify-between">
        <Button
          onClick={() => goToStep(stepIndex - 1)}
          className={stepIndex === 0 ? "invisible" : ""}
        >
          {t("previous")}
        </Button>
        <Button
          style={ButtonStyle.FILLED}
          onClick={() => (last ? setDone(true) : goToStep(stepIndex + 1))}
        >
          {last ? t("finish") : t("next")}
        </Button>
      </div>
      <button
        type="button"
        className="text-xs underline self-start"
        onClick={() => setGuideEnabled(false)}
      >
        {t("turnOff")}
      </button>
    </div>
  );
}

function StepActions(props: GuidePanelProps & { stepId: string }) {
  const t = useTranslations("Guide.steps");
  const { stepId, displaySettings, setDisplaySettings } = props;
  const overlay = displaySettings.overlay;
  const toggleOverlay = (key: "grid" | "paper" | "flipLines") =>
    setDisplaySettings({
      ...displaySettings,
      overlay: { ...overlay, [key]: !overlay[key] },
    });

  if (stepId === "size") {
    return (
      <Button onClick={props.openLayersMenu}>{t("size.openLayers")}</Button>
    );
  }
  if (stepId === "verify") {
    return (
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => toggleOverlay("grid")}>
            {overlay.grid ? t("verify.hideGrid") : t("verify.showGrid")}
          </Button>
          <Button onClick={() => toggleOverlay("paper")}>
            {overlay.paper ? t("verify.hidePaper") : t("verify.showPaper")}
          </Button>
        </div>
        <div className="flex flex-wrap gap-2 items-center">
          {props.calibrationVerified ? (
            <span className="text-green-700 dark:text-green-400">
              {t("verify.verified")}
            </span>
          ) : (
            <Button
              style={ButtonStyle.FILLED}
              onClick={props.markCalibrationVerified}
            >
              {t("verify.markVerified")}
            </Button>
          )}
          <Button onClick={() => props.setIsCalibrating(true)}>
            {t("verify.recalibrate")}
          </Button>
        </div>
      </div>
    );
  }
  if (stepId === "layout") {
    return (
      <div className="flex flex-wrap gap-2">
        <Button onClick={props.startLineTool}>{t("layout.lineTool")}</Button>
        <Button onClick={() => toggleOverlay("flipLines")}>
          {t("layout.flipLines")}
        </Button>
      </div>
    );
  }
  return null;
}

function SettingsTab({
  settings,
  setGuideEnabled,
  unsilenceWarning,
  toolSettings,
  setToolSettings,
}: GuidePanelProps) {
  const t = useTranslations("Guide.settings");
  const w = useTranslations("Warnings");
  const silenced = WARNING_IDS.filter((id) =>
    settings.silencedWarnings.includes(id),
  );
  return (
    <div className="flex flex-col gap-4">
      <section className="flex flex-col gap-1">
        <h2 className="font-semibold">{t("toolsTitle")}</h2>
        <label className="flex gap-2 items-start cursor-pointer">
          <input
            type="checkbox"
            className="mt-1"
            checked={toolSettings.simpleMode}
            onChange={(e) =>
              setToolSettings({
                ...toolSettings,
                simpleMode: e.target.checked,
              })
            }
          />
          <span>{t("simpleMode")}</span>
        </label>
        <p className="text-xs">
          {toolSettings.simpleMode ? t("simpleModeOn") : t("simpleModeOff")}
        </p>
        <label
          className={`flex gap-2 items-start mt-1 ${toolSettings.simpleMode ? "opacity-50" : "cursor-pointer"}`}
        >
          <input
            type="checkbox"
            className="mt-1"
            disabled={toolSettings.simpleMode}
            checked={toolSettings.cameraTools && !toolSettings.simpleMode}
            onChange={(e) =>
              setToolSettings({
                ...toolSettings,
                cameraTools: e.target.checked,
              })
            }
          />
          <span>{t("cameraTools")}</span>
        </label>
      </section>
      <section className="flex flex-col gap-1">
        <h2 className="font-semibold">{t("guideTitle")}</h2>
        <label className="flex gap-2 items-center cursor-pointer">
          <input
            type="checkbox"
            checked={settings.guideEnabled === true}
            onChange={(e) => setGuideEnabled(e.target.checked)}
          />
          {t("guideOn")}
        </label>
        {settings.guideEnabled === false && (
          <p className="text-xs">{t("guideOffNote")}</p>
        )}
      </section>
      <section className="flex flex-col gap-1">
        <h2 className="font-semibold">{t("warningsTitle")}</h2>
        <p className="text-xs">{t("warningsDescription")}</p>
        {silenced.length === 0 ? (
          <p>{t("noneSilenced")}</p>
        ) : (
          <>
            <ul className="flex flex-col gap-1">
              {silenced.map((id) => (
                <li
                  key={id}
                  className="flex justify-between gap-2 items-center"
                >
                  <span>
                    {(w.raw(`${id}.title`) as string).replace(/\{\w+\}/g, "…")}
                  </span>
                  <button
                    type="button"
                    className="underline text-xs"
                    onClick={() => unsilenceWarning(id)}
                  >
                    {t("unsilence")}
                  </button>
                </li>
              ))}
            </ul>
            <Button onClick={() => unsilenceWarning(null)}>
              {t("unsilenceAll")}
            </Button>
          </>
        )}
      </section>
    </div>
  );
}

/** The printed first-evening guide (docs/first-evening-guide.md), in the app. */
function FirstEveningTab() {
  const t = useTranslations("FirstEvening");
  const list = (keys: string[]) => (
    <ul className="list-disc ml-5 flex flex-col gap-1">
      {keys.map((k) => (
        <li key={k}>{t(k as any)}</li>
      ))}
    </ul>
  );
  const section = (title: string, body: React.ReactNode) => (
    <section className="flex flex-col gap-1">
      <h3 className="font-semibold">{t(title as any)}</h3>
      {body}
    </section>
  );
  return (
    <div className="flex flex-col gap-3" data-testid="first-evening">
      <h2 className="font-semibold text-base">{t("title")}</h2>
      {section(
        "needTitle",
        list(["need1", "need2", "need3", "need4", "need5"]),
      )}
      {[1, 2, 3, 4, 5].map((n) => (
        <div key={n}>
          {section(`step${n}Title`, <p>{t(`step${n}` as any)}</p>)}
        </div>
      ))}
      {section("offTitle", list(["off1", "off2", "off3", "off4"]))}
      {section("moreTitle", <p>{t("more")}</p>)}
      <p className="text-xs">{t("saved")}</p>
    </div>
  );
}
