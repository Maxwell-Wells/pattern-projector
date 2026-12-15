import {
  Dispatch,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useTranslations } from "next-intl";
import { IconButton } from "@/_components/buttons/icon-button";
import { CamButton as Button } from "./camera-button";
import CameraIcon from "@/_icons/camera-icon";
import CloseIcon from "@/_icons/close-icon";
import { useCamera } from "@/_hooks/use-camera";
import {
  useTransformContext,
  useTransformerContext,
} from "@/_hooks/use-transform-context";
import { PointAction } from "@/_reducers/pointsReducer";
import { Point } from "@/_lib/point";
import {
  CameraSettings,
  loadCameraSettings,
  loadDriftReference,
  loadPointsBackup,
  saveCameraSettings,
  saveDriftReference,
  saveLineColour,
  savePointsBackup,
} from "@/_lib/camera/storage";
import {
  DriftReference,
  DriftReport,
  checkMarkerDrift,
} from "@/_lib/camera/drift";
import { LineColourName } from "@/_lib/camera/contrast";
import { VisionClient } from "@/_lib/camera/vision-client";
import { DisplaySettings, Theme, themes } from "@/_lib/display-settings";
import { CameraSession, CaptureOverlay, mmPerUnit } from "./camera-session";
import { CameraPreview, PreviewState } from "./camera-preview";
import { CalibrateTab } from "./camera-calibrate-tab";
import { DriftTab } from "./camera-drift-tab";
import { FabricTab } from "./camera-fabric-tab";
import { StickersTab } from "./camera-stickers-tab";
import { ButtonsTab, ProjectedButtons } from "./camera-buttons";

type Tab = "calibrate" | "drift" | "fabric" | "stickers" | "buttons";
const TABS: Tab[] = ["calibrate", "drift", "fabric", "stickers", "buttons"];

const fieldClass =
  "border border-gray-500 rounded px-1 bg-white dark:bg-black text-black dark:text-white";

export default function CameraTools({
  points,
  dispatch,
  width,
  height,
  unitOfMeasure,
  displaySettings,
  setDisplaySettings,
  lineColour,
  setLineColour,
  isIdle,
  menusHidden,
}: {
  points: Point[];
  dispatch: Dispatch<PointAction>;
  width: number;
  height: number;
  unitOfMeasure: string;
  displaySettings: DisplaySettings;
  setDisplaySettings: (d: DisplaySettings) => void;
  lineColour: LineColourName | null;
  setLineColour: (c: LineColourName | null) => void;
  isIdle: boolean;
  menusHidden: boolean;
}) {
  const t = useTranslations("Camera");
  const camera = useCamera();
  const localTransform = useTransformContext();
  const transformer = useTransformerContext();
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<Tab>("calibrate");
  const [settings, setSettings] = useState<CameraSettings>(() =>
    loadCameraSettings(),
  );
  const [reference, setReferenceState] = useState<DriftReference | null>(null);
  const [overlay, setOverlay] = useState<CaptureOverlay>(null);
  const [preview, setPreview] = useState<PreviewState>({ shapes: [] });
  const [report, setReport] = useState<DriftReport | null>(null);
  const [notice, setNotice] = useState<{
    msg: string;
    level: "info" | "warn";
  } | null>(null);
  const [buttonsOn, setButtonsOn] = useState(false);
  const cancelRef = useRef(false);
  const visionRef = useRef<VisionClient | null>(null);
  const lastIdleCheck = useRef(Date.now());

  useEffect(() => {
    setSettings(loadCameraSettings());
    setReferenceState(loadDriftReference());
    return () => visionRef.current?.dispose();
  }, []);

  const vision = useMemo(
    () => ({
      run: (op: any, input: any) =>
        (visionRef.current ??= new VisionClient()).run(op, input),
    }),
    [],
  ) as unknown as VisionClient;

  const updateSettings = useCallback((patch: Partial<CameraSettings>) => {
    setSettings((s) => {
      const n = { ...s, ...patch };
      saveCameraSettings(n);
      return n;
    });
  }, []);

  const setReference = useCallback((r: DriftReference | null) => {
    setReferenceState(r);
    if (r) saveDriftReference(r);
  }, []);

  const notify = useCallback((msg: string, level: "info" | "warn" = "info") => {
    setNotice({ msg, level });
  }, []);

  // Escape aborts any running capture sequence and restores the normal display.
  useEffect(() => {
    if (!overlay) return;
    const f = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        cancelRef.current = true;
        setOverlay(null);
      }
    };
    document.addEventListener("keydown", f);
    return () => document.removeEventListener("keydown", f);
  }, [overlay]);

  const runPassiveDriftCheck = useCallback(async () => {
    if (!reference || camera.status !== "on") return;
    const gray = camera.grabGray();
    if (!gray) return;
    const markers = await vision.run("markers", { gray });
    const r = checkMarkerDrift(reference, markers, settings.driftThresholdMm);
    setReport(r);
    if (r.status === "warn") {
      notify(
        r.missing.length
          ? t("noticeMissing", { ids: r.missing.join(", ") })
          : t("noticeDrift", { mm: r.maxShiftMm.toFixed(1) }),
        "warn",
      );
    } else if (r.status === "ok") {
      notify(t("noticeOk", { mm: r.maxShiftMm.toFixed(1) }));
    } else {
      notify(t("driftUnknown"), "warn");
    }
  }, [reference, camera, vision, settings.driftThresholdMm, notify, t]);

  // Optional idle check: passive (markers only), never projects anything.
  useEffect(() => {
    if (!settings.idleCheck) return;
    const id = setInterval(() => {
      if (
        isIdle &&
        reference &&
        camera.status === "on" &&
        Date.now() - lastIdleCheck.current >= settings.idleMinutes * 60000
      ) {
        lastIdleCheck.current = Date.now();
        runPassiveDriftCheck();
      }
    }, 15000);
    return () => clearInterval(id);
  }, [
    settings.idleCheck,
    settings.idleMinutes,
    isIdle,
    reference,
    camera.status,
    runPassiveDriftCheck,
  ]);

  const session: CameraSession = {
    camera,
    vision,
    settings,
    updateSettings,
    matWidthMm: width * mmPerUnit(unitOfMeasure),
    matHeightMm: height * mmPerUnit(unitOfMeasure),
    points,
    applyPoints: (p) => {
      savePointsBackup(points);
      dispatch({ type: "set", points: p });
    },
    restorePoints: () => {
      const p = loadPointsBackup();
      if (!p || p.length !== 4) return false;
      dispatch({ type: "set", points: p });
      return true;
    },
    reference,
    setReference,
    setOverlay,
    cancelRef,
    localTransform,
    setLocalTransform: transformer.setLocalTransform,
    cycleTheme: () => {
      const list = themes();
      const next =
        list[(list.indexOf(displaySettings.theme) + 1) % list.length];
      setDisplaySettings({ ...displaySettings, theme: next });
    },
    lineColour,
    setLineColour: (c) => {
      const colour = c as LineColourName | null;
      saveLineColour(colour);
      setLineColour(colour);
      // The coloured line needs the dark-field (inverted) rendering.
      if (colour && displaySettings.theme !== Theme.Dark) {
        setDisplaySettings({ ...displaySettings, theme: Theme.Dark });
      }
    },
    notify,
    runPassiveDriftCheck,
  };

  const content = (() => {
    switch (tab) {
      case "calibrate":
        return (
          <CalibrateTab
            s={session}
            setPreview={setPreview}
            fieldClass={fieldClass}
          />
        );
      case "drift":
        return (
          <DriftTab
            s={session}
            setPreview={setPreview}
            fieldClass={fieldClass}
            report={report}
            setReport={setReport}
          />
        );
      case "fabric":
        return <FabricTab s={session} setPreview={setPreview} />;
      case "stickers":
        return <StickersTab s={session} setPreview={setPreview} />;
      case "buttons":
        return (
          <ButtonsTab
            s={session}
            enabled={buttonsOn}
            setEnabled={setButtonsOn}
            setPreview={setPreview}
          />
        );
    }
  })();

  return (
    <>
      <div className={menusHidden ? "hidden" : ""}>
        <IconButton
          className="fixed right-2 bottom-4 z-40 !p-2 border-2 border-black dark:border-white"
          onClick={() => setOpen((o) => !o)}
          active={open}
        >
          <CameraIcon ariaLabel={t("title")} />
        </IconButton>
      </div>
      <section
        aria-label={t("title")}
        className={`fixed right-2 bottom-20 z-40 w-[28rem] max-w-[95vw] max-h-[75vh] overflow-y-auto rounded border-2 border-black dark:border-white bg-white dark:bg-black text-black dark:text-white p-3 ${open && !menusHidden ? "" : "hidden"}`}
      >
        <div className="flex justify-between items-center mb-2">
          <h2 className="font-bold text-lg">{t("title")}</h2>
          <IconButton onClick={() => setOpen(false)}>
            <CloseIcon ariaLabel={t("close")} />
          </IconButton>
        </div>
        <p className="text-xs mb-2">{t("privacy")}</p>
        <div className="flex flex-wrap gap-2 items-center mb-2">
          {camera.status === "on" ? (
            <Button onClick={camera.stop}>{t("stopCamera")}</Button>
          ) : (
            <Button
              onClick={() => camera.start(settings.deviceId)}
              disabled={camera.status === "starting"}
            >
              {t("startCamera")}
            </Button>
          )}
          {camera.devices.length > 1 && (
            <select
              className={fieldClass}
              aria-label={t("device")}
              value={settings.deviceId ?? ""}
              onChange={(e) => {
                updateSettings({ deviceId: e.target.value || null });
                camera.start(e.target.value || null);
              }}
            >
              {camera.devices.map((d, i) => (
                <option key={d.deviceId} value={d.deviceId}>
                  {d.label || `${t("camera")} ${i + 1}`}
                </option>
              ))}
            </select>
          )}
          {camera.size && (
            <span className="text-xs">
              {camera.size.width}x{camera.size.height}
            </span>
          )}
        </div>
        {camera.status === "error" && (
          <p
            role="alert"
            className="text-red-700 dark:text-red-400 text-sm mb-2"
          >
            {t("cameraError", { error: camera.error ?? "" })}
          </p>
        )}
        <div className={camera.status === "on" ? "mb-2" : "mb-2 opacity-40"}>
          <CameraPreview
            camera={camera}
            shapes={preview.shapes}
            onPick={preview.onPick}
            label={t("preview")}
          />
        </div>
        <div role="tablist" className="flex flex-wrap gap-1 mb-2">
          {TABS.map((id) => (
            <button
              key={id}
              role="tab"
              aria-selected={tab === id}
              onClick={() => setTab(id)}
              className={`px-2 py-1 rounded border border-black dark:border-white text-sm ${tab === id ? "bg-black text-white dark:bg-white dark:text-black" : ""}`}
            >
              {t(`tab.${id}` as any)}
            </button>
          ))}
        </div>
        {content}
      </section>

      {buttonsOn && (
        <ProjectedButtons
          s={session}
          theme={displaySettings.theme}
          onHide={() => setButtonsOn(false)}
        />
      )}

      {notice && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed bottom-2 left-2 z-40 max-w-sm rounded border-2 p-2 text-sm bg-white text-black dark:bg-black dark:text-white ${notice.level === "warn" ? "border-amber-500" : "border-gray-500"}`}
        >
          <div className="flex gap-2 items-start">
            <span>{notice.msg}</span>
            <button
              type="button"
              className="underline"
              onClick={() => setNotice(null)}
            >
              {t("dismiss")}
            </button>
          </div>
        </div>
      )}

      {overlay && (
        <div
          className="fixed inset-0 z-[100] bg-black cursor-none"
          role="presentation"
        >
          <span className="absolute left-2 top-2 text-xs text-gray-600">
            {t("escToCancel")}
          </span>
          {overlay.kind === "dot" && (
            <div
              className="absolute rounded-full bg-white"
              style={{
                left: overlay.x - 14,
                top: overlay.y - 14,
                width: 28,
                height: 28,
              }}
            />
          )}
        </div>
      )}
    </>
  );
}
