import {
  Dispatch,
  MutableRefObject,
  SetStateAction,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { useTranslations } from "next-intl";
import { Matrix } from "ml-matrix";

import {
  useTransformContext,
  useTransformerContext,
} from "@/_hooks/use-transform-context";
import { useTableControls } from "@/_hooks/use-table-controls";
import {
  ControlAction,
  ControlsConfig,
  formatNudgeStep,
  formatToken,
  getBlockReason,
  isNudge,
  nudgeStepPx,
  nudgeVector,
  unlockDecision,
} from "@/_lib/table-controls";
import {
  DisplaySettings,
  fillColor,
  strokeColor,
  themes,
} from "@/_lib/display-settings";
import { Point } from "@/_lib/point";
import { RestoreTransforms } from "@/_lib/geometry";
import { LineActions, LineStatus } from "@/_components/canvases/measure-canvas";
import StatusStrip from "@/_components/status-strip";
import LockIcon from "@/_icons/lock-icon";
import { useOptionalPieces } from "@/_hooks/use-pieces";
import { useOptionalLayout } from "@/_hooks/use-layout";
import { CSS_PIXELS_PER_INCH } from "@/_lib/pixels-per-inch";

const FEEDBACK_MS = 2500;

export interface Feedback {
  text: string;
  at: number;
}

let audioContext: AudioContext | null = null;
function beep(ok: boolean) {
  try {
    if (!audioContext) audioContext = new AudioContext();
    const ctx = audioContext;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.value = ok ? 880 : 220;
    gain.gain.value = 0.08;
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + (ok ? 0.06 : 0.15));
  } catch (e) {
    // Audio is a nicety; ignore failures.
  }
}

export default function TableControls({
  config,
  setConfig,
  locked,
  setLocked,
  enabled,
  isCalibrating,
  fileOpen,
  displaySettings,
  setDisplaySettings,
  magnifying,
  setMagnifying,
  zoomedOut,
  setZoomedOut,
  measuring,
  setMeasuring,
  calibrationTransform,
  setRestoreTransforms,
  gridCenter,
  layoutWidth,
  layoutHeight,
  unitOfMeasure,
  calibrationWidth,
  calibrationHeight,
  screenPxPerMm,
  patternScale,
  lineActionsRef,
  lineStatus,
}: {
  config: ControlsConfig;
  setConfig: (config: ControlsConfig) => void;
  locked: boolean;
  setLocked: (locked: boolean) => void;
  enabled: boolean;
  isCalibrating: boolean;
  fileOpen: boolean;
  displaySettings: DisplaySettings;
  setDisplaySettings: (settings: DisplaySettings) => void;
  magnifying: boolean;
  setMagnifying: Dispatch<SetStateAction<boolean>>;
  zoomedOut: boolean;
  setZoomedOut: Dispatch<SetStateAction<boolean>>;
  measuring: boolean;
  setMeasuring: Dispatch<SetStateAction<boolean>>;
  calibrationTransform: Matrix;
  setRestoreTransforms: Dispatch<SetStateAction<RestoreTransforms | null>>;
  gridCenter: Point;
  layoutWidth: number;
  layoutHeight: number;
  unitOfMeasure: string;
  calibrationWidth: number;
  calibrationHeight: number;
  screenPxPerMm: number;
  patternScale: number;
  lineActionsRef: MutableRefObject<LineActions | null>;
  lineStatus: LineStatus;
}) {
  const t = useTranslations("TableControls");
  const transformer = useTransformerContext();
  const transform = useTransformContext();
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [, setTick] = useState(0);
  const unlockArmedAt = useRef<number | null>(null);
  const { settings, bindings } = config;
  // Routing (see docs/shortcuts.md): the same physical controls (arrows,
  // Page Up/Down on a clicker, a pedal, numpad, gamepad) drive whatever is
  // being worked on: layout sections while projecting a fabric layout, pattern
  // pieces when there are pieces, otherwise lines from the line tool.
  const pieces = useOptionalPieces();
  const layout = useOptionalLayout();
  const piecesActive =
    !!pieces && !pieces.interactionDisabled && pieces.pieces.length > 0;
  const pieceSelected = piecesActive && pieces?.selected != null;
  const sectionsActive = !!layout && layout.projecting && !!layout.fabric;

  // Clear stale feedback (a single timer, no animation).
  useEffect(() => {
    if (!feedback) return;
    const id = setTimeout(() => setTick((n) => n + 1), FEEDBACK_MS + 50);
    return () => clearTimeout(id);
  }, [feedback]);
  const feedbackVisible =
    feedback !== null && Date.now() - feedback.at < FEEDBACK_MS;

  const say = useCallback(
    (text: string, ok = true) => {
      setFeedback({ text, at: Date.now() });
      if (settings.beep) beep(ok);
    },
    [settings.beep],
  );

  const lockKey = bindings["lock.toggle"][0];

  function toggleOverlay(key: keyof DisplaySettings["overlay"]) {
    const value = !displaySettings.overlay[key];
    setDisplaySettings({
      ...displaySettings,
      overlay: { ...displaySettings.overlay, [key]: value },
    });
    return value;
  }

  function run(action: ControlAction): boolean {
    const lines = lineActionsRef.current;
    const onOff = (on: boolean) => (on ? t("on") : t("off"));
    if (isNudge(action)) {
      if (pieceSelected && pieces) {
        // With a piece selected, nudges move the piece (by its nudge step).
        const large = action.startsWith("nudgeLarge");
        const px =
          (pieces.settings.nudgeMm / 25.4) *
          CSS_PIXELS_PER_INCH *
          (large ? 10 : 1);
        pieces.nudge(nudgeVector(action, px));
        say(t("feedback.pieceNudged"));
        return true;
      }
      const large = action.startsWith("nudgeLarge");
      const amount =
        settings.nudgeAmount * (large ? settings.largeNudgeMultiplier : 1);
      const px = nudgeStepPx(amount, settings.nudgeUnit, unitOfMeasure);
      transformer.translate(nudgeVector(action, px));
      say(
        t("feedback.nudged", {
          direction: t(`directions.${action.split(".")[1]}` as any),
          step: formatNudgeStep(amount, settings.nudgeUnit, unitOfMeasure),
        }),
      );
      return true;
    }
    switch (action) {
      case "line.next":
      case "line.previous": {
        const dir = action === "line.next" ? 1 : -1;
        if (sectionsActive && layout) {
          layout.setSection(layout.section + dir);
          say(t(dir > 0 ? "feedback.sectionNext" : "feedback.sectionPrevious"));
          return true;
        }
        if (piecesActive && pieces) {
          pieces.step(dir);
          say(t(dir > 0 ? "feedback.pieceNext" : "feedback.piecePrevious"));
          return true;
        }
        const ok = action === "line.next" ? lines?.next() : lines?.previous();
        if (!ok) {
          say(t("feedback.noLines"), false);
          return true;
        }
        say(t(`feedback.${action}` as any));
        return true;
      }
      case "line.markCut":
        if (pieceSelected && pieces) {
          pieces.markCut();
          say(t("feedback.pieceCut"));
          return true;
        }
        if (!lines?.markCut()) {
          say(t("feedback.noLineSelected"), false);
          return true;
        }
        say(t("feedback.line.markCut"));
        return true;
      case "line.restoreCut":
        if (pieceSelected && pieces) {
          pieces.unmarkCut();
          say(t("feedback.pieceUncut"));
          return true;
        }
        if (!lines?.restoreCut()) {
          say(t("feedback.nothingToRestore"), false);
          return true;
        }
        say(t("feedback.line.restoreCut"));
        return true;
      case "line.flipAlong":
        if (!lines?.flipAlong()) {
          say(t("feedback.noLineSelected"), false);
          return true;
        }
        say(t("feedback.line.flipAlong"));
        return true;
      case "line.toggleTool":
        setMeasuring(!measuring);
        say(t("feedback.line.toggleTool", { state: onOff(!measuring) }));
        return true;
      case "view.rotate90":
        transformer.rotate(gridCenter, 90);
        break;
      case "view.flipHorizontal":
        transformer.flipHorizontal(gridCenter);
        break;
      case "view.flipVertical":
        transformer.flipVertical(gridCenter);
        break;
      case "view.recenter":
        transformer.recenter(gridCenter, layoutWidth, layoutHeight);
        break;
      case "view.magnify":
        if (magnifying) {
          setMagnifying(false);
          say(t("feedback.view.magnify", { state: t("off") }));
        } else {
          // Magnify about the centre of the calibrated area.
          setRestoreTransforms({
            localTransform: transform.clone(),
            calibrationTransform: calibrationTransform.clone(),
          });
          transformer.magnify(5, gridCenter);
          setMagnifying(true);
          say(t("feedback.view.magnify", { state: t("on") }));
        }
        return true;
      case "view.zoomOut":
        setZoomedOut(!zoomedOut);
        say(t("feedback.view.zoomOut", { state: onOff(!zoomedOut) }));
        return true;
      case "display.invertTheme": {
        const all = themes();
        const theme =
          all[(all.indexOf(displaySettings.theme) + 1) % all.length];
        setDisplaySettings({ ...displaySettings, theme });
        say(t("feedback.display.invertTheme", { theme }));
        return true;
      }
      case "overlay.toggleAll": {
        // "disabled" hides every overlay.
        const hidden = toggleOverlay("disabled");
        say(t("feedback.overlay.toggleAll", { state: onOff(!hidden) }));
        return true;
      }
      case "overlay.grid":
      case "overlay.border":
      case "overlay.paper":
      case "overlay.flipLines": {
        const key = action.split(".")[1] as keyof DisplaySettings["overlay"];
        const on = toggleOverlay(key);
        say(t(`feedback.${action}` as any, { state: onOff(on) }));
        return true;
      }
      case "lock.toggle": {
        if (!locked) {
          setLocked(true);
          unlockArmedAt.current = null;
          say(t("feedback.locked"));
          return true;
        }
        const now = Date.now();
        const decision = unlockDecision(
          unlockArmedAt.current,
          now,
          settings.requireDoublePressToUnlock,
        );
        if (decision === "arm") {
          unlockArmedAt.current = now;
          say(t("feedback.pressAgainToUnlock"));
        } else {
          unlockArmedAt.current = null;
          setLocked(false);
          say(t("feedback.unlocked"));
        }
        return true;
      }
      case "status.toggle": {
        const enabled = !settings.statusStrip.enabled;
        setConfig({
          ...config,
          settings: {
            ...settings,
            statusStrip: { ...settings.statusStrip, enabled },
          },
        });
        say(t("feedback.status.toggle", { state: onOff(enabled) }));
        return true;
      }
    }
    say(t(`feedback.${action}` as any));
    return true;
  }

  useTableControls({
    bindings,
    enabled,
    gamepadEnabled: settings.gamepadEnabled,
    onAction: (action) => {
      const reason = getBlockReason(
        action,
        {
          calibrating: isCalibrating,
          fileOpen,
          locked,
          zoomedOut,
          magnifying,
        },
        settings,
      );
      if (reason === "scope") return false;
      if (reason === "locked") {
        say(
          t("feedback.blockedLocked", {
            action: t(`actions.${action}` as any),
          }),
          false,
        );
        return true;
      }
      if (reason === "view") {
        say(t("feedback.blockedView"), false);
        return true;
      }
      if (action !== "lock.toggle") unlockArmedAt.current = null;
      return run(action);
    },
  });

  // Lock shield: swallow wheel events natively (React's are passive).
  const shieldRef = useCallback((el: HTMLDivElement | null) => {
    if (!el) return;
    el.addEventListener("wheel", (e) => e.preventDefault(), {
      passive: false,
    });
  }, []);

  const projecting = !isCalibrating;
  const showShield = locked && projecting;
  const stripOn = settings.statusStrip.enabled && projecting && fileOpen;
  const lastAction = feedbackVisible ? feedback?.text ?? null : null;

  return (
    <>
      {showShield && (
        <div
          ref={shieldRef}
          data-testid="lock-shield"
          aria-label={t("lockedShield")}
          className="absolute inset-0 w-screen h-screen cursor-not-allowed touch-none"
          onPointerDown={(e) => {
            e.preventDefault();
            say(
              lockKey
                ? t(
                    settings.requireDoublePressToUnlock
                      ? "feedback.lockedHintTwice"
                      : "feedback.lockedHint",
                    { key: formatToken(lockKey) },
                  )
                : t("feedback.lockedHintNoKey"),
              false,
            );
          }}
          onPointerMove={(e) => e.preventDefault()}
          onContextMenu={(e) => e.preventDefault()}
        />
      )}
      {stripOn && (
        <StatusStrip
          settings={settings.statusStrip}
          theme={displaySettings.theme}
          screenPxPerMm={screenPxPerMm}
          locked={locked}
          lineStatus={lineStatus}
          patternScale={patternScale}
          calibrationWidth={calibrationWidth}
          calibrationHeight={calibrationHeight}
          unitOfMeasure={unitOfMeasure}
          lastAction={settings.showFeedback ? lastAction : null}
        />
      )}
      {projecting &&
        !stripOn &&
        (locked || (settings.showFeedback && lastAction)) && (
          <div
            role="status"
            data-testid="controls-indicator"
            className="fixed bottom-2 right-2 flex items-center gap-2 px-3 py-1 text-2xl font-semibold rounded border-2 pointer-events-none"
            style={{
              color: strokeColor(displaySettings.theme),
              background: fillColor(displaySettings.theme),
              borderColor: strokeColor(displaySettings.theme),
            }}
          >
            {locked && (
              <span className="flex items-center gap-1">
                <LockIcon ariaLabel={t("locked")} />
                {t("locked")}
              </span>
            )}
            {settings.showFeedback && lastAction && <span>{lastAction}</span>}
          </div>
        )}
    </>
  );
}
