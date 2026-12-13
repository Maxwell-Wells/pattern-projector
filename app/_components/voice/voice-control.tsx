import { useLocale, useMessages, useTranslations } from "next-intl";
import {
  Dispatch,
  MutableRefObject,
  SetStateAction,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import enMessages from "../../../messages/en.json";
import { Button } from "@/_components/buttons/button";
import Modal from "@/_components/modal/modal";
import ModalContent from "@/_components/modal/modal-content";
import { ModalActions } from "@/_components/modal/modal-actions";
import { ModalText } from "@/_components/modal/modal-text";
import { ModalTitle } from "@/_components/modal/modal-title";
import { LineActions } from "@/_components/canvases/measure-canvas";
import { Point } from "@/_lib/point";
import { useProjectionActions } from "@/_hooks/use-projection-actions";
import { useSpeechRecognition } from "@/_hooks/use-speech-recognition";
import { useTransformerContext } from "@/_hooks/use-transform-context";
import { DisplaySettings, nextTheme, Theme } from "@/_lib/display-settings";
import {
  blockedWhileLocked,
  blockedWhileZoomed,
  getDefaultVoiceSettings,
  matchVoiceCommand,
  needsProjection,
  nudgeOffset,
  parseVocabulary,
  parseVoiceSettings,
  RawVocabulary,
  SpeechAlternative,
  VOICE_SETTINGS_KEY,
  VoiceCommand,
  VoiceSettings,
  VoiceVocabulary,
} from "@/_lib/voice-commands";

const TOAST_MS = 2500;
const WAKE_ARMED_MS = 8000;

interface Toast {
  text: string;
  ok: boolean;
  id: number;
}

function languageTag(locale: string, language: VoiceSettings["language"]) {
  return language === "en" || locale === "en" ? "en-US" : locale;
}

/**
 * Hands-free voice commands (CTRL-03). Renders the settings dialog, the
 * "listening" indicator and the brief confirmation of what was understood.
 * Commands go through the same transforms the header buttons use.
 */
export default function VoiceControl({
  open,
  setOpen,
  onListeningChange,
  isCalibrating,
  magnifying,
  setMagnifying,
  zoomedOut,
  setZoomedOut,
  displaySettings,
  setDisplaySettings,
  unitOfMeasure,
  width,
  height,
  layoutWidth,
  layoutHeight,
  lineActionsRef,
  workingCenter,
  locked = false,
}: {
  open: boolean;
  setOpen: Dispatch<SetStateAction<boolean>>;
  onListeningChange: (listening: boolean) => void;
  isCalibrating: boolean;
  magnifying: boolean;
  setMagnifying: Dispatch<SetStateAction<boolean>>;
  zoomedOut: boolean;
  setZoomedOut: Dispatch<SetStateAction<boolean>>;
  displaySettings: DisplaySettings;
  setDisplaySettings: (s: DisplaySettings) => void;
  unitOfMeasure: string;
  width: number;
  height: number;
  layoutWidth: number;
  layoutHeight: number;
  lineActionsRef: MutableRefObject<LineActions | null>;
  /** Centre for rotate/flip/recentre (the reach-zone working centre). */
  workingCenter?: Point;
  /** Lock mode (POS-08): commands that move the pattern are refused. */
  locked?: boolean;
}) {
  const tVoice = useTranslations("Voice");
  // Keys such as did.<command> are built at run time.
  const t = tVoice as unknown as (
    key: string,
    values?: Record<string, string | number>,
  ) => string;
  const locale = useLocale();
  const messages = useMessages() as unknown as {
    Voice: { vocabulary: RawVocabulary };
  };
  const transformer = useTransformerContext();
  const projection = useProjectionActions({
    width,
    height,
    unitOfMeasure,
    layoutWidth,
    layoutHeight,
    center: workingCenter,
  });

  const [settings, setSettings] = useState<VoiceSettings>(
    getDefaultVoiceSettings(),
  );
  const [loaded, setLoaded] = useState(false);
  const [toast, setToast] = useState<Toast | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const armedUntil = useRef(0);
  const audio = useRef<AudioContext | null>(null);

  const vocabulary: VoiceVocabulary = useMemo(
    () =>
      parseVocabulary(
        (settings.language === "en"
          ? enMessages.Voice.vocabulary
          : messages.Voice.vocabulary) as RawVocabulary,
      ),
    [settings.language, messages],
  );

  // Latest values for the recogniser callback.
  const live = useRef({
    settings,
    vocabulary,
    isCalibrating,
    magnifying,
    zoomedOut,
    displaySettings,
    unitOfMeasure,
    locked,
  });
  live.current = {
    settings,
    vocabulary,
    isCalibrating,
    magnifying,
    zoomedOut,
    displaySettings,
    unitOfMeasure,
    locked,
  };

  const showToast = useCallback((text: string, ok: boolean) => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
    setToast({ text, ok, id: Date.now() });
    toastTimer.current = setTimeout(() => setToast(null), TOAST_MS);
  }, []);

  const beep = useCallback(() => {
    try {
      const Ctx =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!Ctx) return;
      audio.current = audio.current ?? new Ctx();
      const ctx = audio.current;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = 880;
      gain.gain.value = 0.08;
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.08);
    } catch (e) {}
  }, []);

  const speech = useSpeechRecognition({
    lang: languageTag(locale, settings.language),
    allowCloud: settings.allowCloud,
    onResult: handleResult,
  });
  const { status, error, support, start, stop } = speech;

  function saveSettings(next: VoiceSettings) {
    setSettings(next);
    localStorage.setItem(VOICE_SETTINGS_KEY, JSON.stringify(next));
  }

  function execute(command: VoiceCommand): { ok: boolean; text: string } {
    const s = live.current;
    const fail = (key: string) => ({ ok: false, text: t(`no.${key}`) });
    if (needsProjection(command.id) && s.isCalibrating) {
      return fail("calibrating");
    }
    if (blockedWhileZoomed(command.id) && (s.magnifying || s.zoomedOut)) {
      return fail("zoomed");
    }
    if (blockedWhileLocked(command.id) && s.locked) {
      return fail("locked");
    }
    const done = (key: string, values?: Record<string, string | number>) => ({
      ok: true,
      text: t(`did.${key}`, values),
    });
    const theme = (th: Theme, key: string) => {
      setDisplaySettings({ ...s.displaySettings, theme: th });
      return done(key);
    };
    const lines = lineActionsRef.current;
    switch (command.id) {
      case "next":
        return lines?.next() ? done("next") : fail("noLines");
      case "previous":
        return lines?.previous() ? done("previous") : fail("noLines");
      case "markCut":
        return lines?.markCut() ? done("markCut") : fail("noLines");
      case "flipAlongLine":
        return lines?.flipAlong() ? done("flipAlongLine") : fail("noLines");
      case "nudge": {
        const steps = command.steps ?? 1;
        const direction = command.direction ?? "left";
        transformer.translate(nudgeOffset(direction, steps, s.unitOfMeasure));
        return done("nudge", {
          direction: t(`direction.${direction}`),
          steps,
        });
      }
      case "rotate":
        projection.rotate90();
        return done("rotate");
      case "flipHorizontal":
        projection.flipHorizontal();
        return done("flipHorizontal");
      case "flipVertical":
        projection.flipVertical();
        return done("flipVertical");
      case "recenter":
        projection.recenter();
        return done("recenter");
      case "invert":
        return theme(nextTheme(s.displaySettings.theme), "invert");
      case "linesWhite":
        return theme(Theme.Dark, "linesWhite");
      case "linesGreen":
        return theme(Theme.Green, "linesGreen");
      case "linesBlack":
        return theme(Theme.Light, "linesBlack");
      case "gridOn":
      case "gridOff": {
        const on = command.id === "gridOn";
        setDisplaySettings({
          ...s.displaySettings,
          overlay: {
            ...s.displaySettings.overlay,
            grid: on,
            disabled: on ? false : s.displaySettings.overlay.disabled,
          },
        });
        return done(command.id);
      }
      case "magnify":
        if (s.zoomedOut) return fail("zoomed");
        setMagnifying(!s.magnifying);
        return done(s.magnifying ? "magnifyOff" : "magnifyOn");
      case "zoomOut":
        if (s.magnifying) return fail("zoomed");
        setZoomedOut(!s.zoomedOut);
        return done(s.zoomedOut ? "zoomOutOff" : "zoomOutOn");
      case "stopListening":
        stop();
        return done("stopListening");
    }
  }

  function handleResult(alternatives: SpeechAlternative[]) {
    const s = live.current;
    const result = matchVoiceCommand(alternatives, {
      vocabulary: s.vocabulary,
      wakeWord: s.settings.useWakeWord ? s.settings.wakeWord : null,
      armed: Date.now() < armedUntil.current,
      minConfidence: s.settings.minConfidence,
    });
    switch (result.kind) {
      case "wake":
        armedUntil.current = Date.now() + WAKE_ARMED_MS;
        showToast(t("wakeHeard"), true);
        if (s.settings.beep) beep();
        return;
      case "command": {
        armedUntil.current = 0;
        const outcome = execute(result.command);
        showToast(outcome.text, outcome.ok);
        if (outcome.ok && s.settings.beep) beep();
        return;
      }
      case "ambiguous":
        showToast(t("no.ambiguous", { text: result.heard }), false);
        return;
      case "invalid-amount":
        showToast(t("no.invalidAmount"), false);
        return;
      case "low-confidence":
        showToast(t("no.lowConfidence", { text: result.heard }), false);
        return;
      case "none":
        // Only comment on speech that was addressed to us.
        if (result.addressed && s.settings.useWakeWord && result.heard) {
          showToast(t("no.noMatch", { text: result.heard }), false);
        }
        return;
    }
  }

  // Load saved settings. If voice was on, try to resume (works without a
  // prompt only if the microphone permission was already granted).
  useEffect(() => {
    const saved = parseVoiceSettings(localStorage.getItem(VOICE_SETTINGS_KEY));
    setSettings(saved);
    setLoaded(true);
  }, []);

  const resumed = useRef(false);
  useEffect(() => {
    if (loaded && !resumed.current && support.supported) {
      resumed.current = true;
      if (settings.enabled) start();
    }
  }, [loaded, support.supported, settings.enabled, start]);

  useEffect(() => {
    onListeningChange(status !== "off");
  }, [status, onListeningChange]);

  useEffect(
    () => () => {
      if (toastTimer.current) clearTimeout(toastTimer.current);
    },
    [],
  );

  const errorText = error
    ? error.kind === "permission"
      ? t("errorPermission")
      : error.kind === "network"
        ? t("errorNetwork")
        : error.kind === "no-mic"
          ? t("errorNoMic")
          : error.kind === "cloud-refused"
            ? t("cloudRefused")
            : error.kind === "language-not-installed"
              ? t("languageNotInstalled")
              : t("errorOther", { error: error.detail ?? "" })
    : null;

  // Surface an error that stops listening, even with the dialog closed.
  useEffect(() => {
    if (errorText) showToast(errorText, false);
  }, [errorText, showToast]);

  function setEnabled(enabled: boolean) {
    saveSettings({ ...settings, enabled });
    if (enabled) {
      start();
    } else {
      stop();
    }
  }

  const checkbox = (
    id: string,
    label: string,
    checked: boolean,
    onChange: (v: boolean) => void,
    disabled = false,
  ) => (
    <label
      htmlFor={id}
      className="flex items-start gap-2 py-1 text-sm text-gray-900"
    >
      <input
        id={id}
        type="checkbox"
        className="mt-1"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span>{label}</span>
    </label>
  );

  const listening = status !== "off";

  return (
    <>
      <Modal open={open}>
        <ModalTitle>{t("title")}</ModalTitle>
        <ModalContent>
          {!support.supported ? (
            <>
              <h4 className="font-semibold text-gray-900">
                {t("unsupportedTitle")}
              </h4>
              <ModalText>{t("unsupported")}</ModalText>
            </>
          ) : (
            <div className="text-gray-900">
              <p className="text-sm text-gray-600 mb-2">{t("intro")}</p>
              {checkbox(
                "voice-enabled",
                t("enable"),
                settings.enabled,
                setEnabled,
              )}
              {errorText && (
                <p role="alert" className="text-sm text-red-700 my-2">
                  {errorText}
                </p>
              )}
              <div className="my-2 flex gap-2">
                {settings.enabled && (
                  <Button onClick={() => (listening ? stop() : start())}>
                    {listening ? t("stopListening") : t("startListening")}
                  </Button>
                )}
              </div>
              {checkbox(
                "voice-wake",
                t("useWakeWord"),
                settings.useWakeWord,
                (v) => saveSettings({ ...settings, useWakeWord: v }),
              )}
              {settings.useWakeWord && (
                <label className="block text-sm ml-6 mb-1">
                  {t("wakeWord")}
                  <input
                    type="text"
                    className="ml-2 border border-gray-400 rounded px-1"
                    value={settings.wakeWord}
                    onChange={(e) =>
                      setSettings({ ...settings, wakeWord: e.target.value })
                    }
                    onBlur={() =>
                      saveSettings(parseVoiceSettings(JSON.stringify(settings)))
                    }
                  />
                  <span className="block text-xs text-gray-600">
                    {t("wakeWordHint")}
                  </span>
                </label>
              )}
              {checkbox("voice-beep", t("beep"), settings.beep, (v) =>
                saveSettings({ ...settings, beep: v }),
              )}
              <label className="block text-sm py-1">
                {t("minConfidence")}: {Math.round(settings.minConfidence * 100)}
                %
                <input
                  type="range"
                  min={0}
                  max={0.9}
                  step={0.05}
                  className="block w-full"
                  value={settings.minConfidence}
                  onChange={(e) =>
                    saveSettings({
                      ...settings,
                      minConfidence: Number(e.target.value),
                    })
                  }
                />
                <span className="block text-xs text-gray-600">
                  {t("minConfidenceHint")}
                </span>
              </label>
              {locale !== "en" && (
                <label className="block text-sm py-1">
                  {t("language")}
                  <select
                    className="ml-2 border border-gray-400 rounded"
                    value={settings.language}
                    onChange={(e) =>
                      saveSettings({
                        ...settings,
                        language: e.target.value === "en" ? "en" : "app",
                      })
                    }
                  >
                    <option value="app">{t("languageApp")}</option>
                    <option value="en">{t("languageEn")}</option>
                  </select>
                </label>
              )}
              <h4 className="font-semibold mt-3">{t("privacyTitle")}</h4>
              <p className="text-sm mt-1">
                {support.onDeviceCapable
                  ? t("localSupported")
                  : t("localUnsupported")}
              </p>
              {checkbox(
                "voice-cloud",
                t("allowCloud"),
                settings.allowCloud,
                (v) => saveSettings({ ...settings, allowCloud: v }),
              )}
              <ul className="list-disc ml-5 text-xs text-gray-700 mt-1">
                <li>{t("privacyLocal")}</li>
                <li>{t("privacyChrome")}</li>
                <li>{t("privacySafari")}</li>
                <li>{t("privacyFirefox")}</li>
                <li>{t("privacyApp")}</li>
              </ul>
              <h4 className="font-semibold mt-3">{t("commandsTitle")}</h4>
              <p className="text-xs text-gray-700">{t("commandsHelp")}</p>
            </div>
          )}
        </ModalContent>
        <ModalActions>
          <Button onClick={() => setOpen(false)}>{t("close")}</Button>
        </ModalActions>
      </Modal>
      {listening && (
        <button
          type="button"
          onClick={stop}
          title={t("stopListening")}
          className="fixed bottom-2 left-2 z-[120] flex items-center gap-2 rounded-full border-2 border-black bg-white px-3 py-1 text-sm text-black"
        >
          <span
            className={`inline-block h-3 w-3 rounded-full bg-red-600 ${status === "listening" ? "animate-pulse" : "opacity-50"}`}
          />
          {status === "starting"
            ? t("starting")
            : settings.useWakeWord
              ? t("listeningWake", { wakeWord: settings.wakeWord })
              : t("listening")}
        </button>
      )}
      <div
        role="status"
        aria-live="polite"
        className="pointer-events-none fixed bottom-12 left-0 z-[120] flex w-full justify-center"
      >
        {toast && (
          <span
            key={toast.id}
            className={`rounded border-2 px-3 py-1 text-base bg-white text-black ${toast.ok ? "border-black" : "border-red-600"}`}
          >
            {toast.text}
          </span>
        )}
      </div>
    </>
  );
}
