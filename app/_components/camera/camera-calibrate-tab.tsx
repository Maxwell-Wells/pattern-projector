import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/_components/buttons/button";
import { CameraSession, captureDark, captureDot } from "./camera-session";
import { PreviewState } from "./camera-preview";
import { dotGrid } from "@/_lib/camera/dots";
import {
  SolveResult,
  matCorners,
  solveCalibration,
} from "@/_lib/camera/calibration-solver";
import {
  DetectedMarker,
  MARKER_COUNT,
  MarkerLayoutOptions,
} from "@/_lib/camera/markers";
import {
  makeDriftReference,
  markerCorrespondences,
} from "@/_lib/camera/drift";
import { generateMarkerPdf } from "@/_lib/camera/marker-pdf";
import { Point } from "@/_lib/point";

type Phase = "idle" | "running" | "review" | "error";

export function CalibrateTab({
  s,
  setPreview,
  fieldClass,
}: {
  s: CameraSession;
  setPreview: (p: PreviewState) => void;
  fieldClass: string;
}) {
  const t = useTranslations("Camera");
  const [mode, setMode] = useState<"markers" | "clicks">("markers");
  const [clicks, setClicks] = useState<Point[]>([]);
  const [phase, setPhase] = useState<Phase>("idle");
  const [progress, setProgress] = useState(0);
  const [errorKey, setErrorKey] = useState<string | null>(null);
  const [errorDetail, setErrorDetail] = useState("");
  const [result, setResult] = useState<SolveResult | null>(null);
  const [usedMarkers, setUsedMarkers] = useState<DetectedMarker[]>([]);
  const [edited, setEdited] = useState<Point[]>([]);
  const [applied, setApplied] = useState(false);
  const [detected, setDetected] = useState(0);
  const [missedDots, setMissedDots] = useState(0);

  const layout: MarkerLayoutOptions = {
    matWidthMm: s.matWidthMm,
    matHeightMm: s.matHeightMm,
    markerSizeMm: s.settings.markerSizeMm,
    insetMm: s.settings.insetMm,
  };

  const corners = ["TL", "TR", "BR", "BL"];

  useEffect(() => {
    setPreview({
      shapes: [
        ...clicks.flatMap((p, i) => [
          { kind: "cross" as const, points: [p], color: "#ffcc00" },
          { kind: "label" as const, points: [p], text: corners[i], color: "#ffcc00" },
        ]),
        ...usedMarkers.map((m) => ({
          kind: "poly" as const,
          points: m.corners,
        })),
      ],
      onPick:
        mode === "clicks" && phase !== "running"
          ? (p) => setClicks((c) => (c.length >= 4 ? [p] : [...c, p]))
          : undefined,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clicks, usedMarkers, mode, phase]);

  async function downloadPdf() {
    const bytes = await generateMarkerPdf(
      s.settings.markerSizeMm,
      s.settings.paper,
    );
    const url = URL.createObjectURL(
      new Blob([bytes as BlobPart], { type: "application/pdf" }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = `calibration-markers-${s.settings.markerSizeMm}mm.pdf`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }

  function fail(key: string, detail = "") {
    setErrorKey(key);
    setErrorDetail(detail);
    setPhase("error");
  }

  async function run() {
    s.cancelRef.current = false;
    setPhase("running");
    setProgress(0);
    setApplied(false);
    setResult(null);
    setErrorKey(null);
    try {
      const dark = await captureDark(s);
      if (!dark) return fail(s.cancelRef.current ? "cancelled" : "noFrame");
      let reference: { camera: Point[]; tableMm: Point[] };
      let markers: DetectedMarker[] = [];
      if (mode === "markers") {
        markers = await s.vision.run("markers", { gray: dark });
        setUsedMarkers(markers);
        setDetected(markers.length);
        if (markers.length < 3) return fail("markersNotFound", String(markers.length));
        reference = markerCorrespondences(markers, layout);
      } else {
        if (clicks.length !== 4) return fail("needFourClicks");
        reference = { camera: clicks, tableMm: matCorners(s.matWidthMm, s.matHeightMm) };
      }
      const sw = window.innerWidth;
      const sh = window.innerHeight;
      const grid = dotGrid(sw, sh);
      const dots = [];
      let missed = 0;
      for (let i = 0; i < grid.length; i++) {
        const r = await captureDot(s, grid[i], dark);
        if (r === null) return fail("cancelled");
        if (r.ok) dots.push({ projector: grid[i], camera: r.dot.centroid });
        else missed++;
        setProgress((i + 1) / grid.length);
      }
      setMissedDots(missed);
      s.setOverlay(null);
      if (dots.length < 8) return fail("fewDots", `${dots.length}/${grid.length}`);
      const res = solveCalibration({
        reference,
        referenceIsMarkers: mode === "markers",
        dots,
        matWidthMm: s.matWidthMm,
        matHeightMm: s.matHeightMm,
        screenWidth: sw,
        screenHeight: sh,
      });
      setResult(res);
      setEdited(res.corners.map((p) => ({ x: Math.round(p.x * 10) / 10, y: Math.round(p.y * 10) / 10 })));
      setPhase("review");
    } catch (e) {
      fail("solveFailed", e instanceof Error ? e.message : String(e));
    } finally {
      s.setOverlay(null);
    }
  }

  function apply() {
    if (!result) return;
    s.applyPoints(edited);
    if (mode === "markers" && usedMarkers.length >= 3) {
      s.setReference(
        makeDriftReference(
          usedMarkers,
          layout,
          result.cameraToTable,
          s.camera.size?.width ?? 0,
          s.camera.size?.height ?? 0,
        ),
      );
    }
    setApplied(true);
  }

  const cameraOn = s.camera.status === "on";
  const acc = result?.accuracy;
  const fmt = (v: number | null | undefined) =>
    v === null || v === undefined ? "-" : v.toFixed(2);

  return (
    <div className="flex flex-col gap-3 text-sm">
      <p>{t("calibrateIntro")}</p>

      <fieldset className="flex flex-col gap-2 border border-gray-400 rounded p-2">
        <legend className="px-1 font-semibold">{t("step1")}</legend>
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-1">
            {t("markerSize")}
            <input
              type="number"
              min={30}
              max={70}
              value={s.settings.markerSizeMm}
              onChange={(e) =>
                s.updateSettings({
                  markerSizeMm: Math.min(70, Math.max(30, Number(e.target.value) || 50)),
                })
              }
              className={`${fieldClass} w-16`}
            />
            mm
          </label>
          <label className="flex items-center gap-1">
            {t("markerInset")}
            <input
              type="number"
              min={0}
              max={60}
              value={s.settings.insetMm}
              onChange={(e) =>
                s.updateSettings({ insetMm: Math.min(60, Math.max(0, Number(e.target.value) || 0)) })
              }
              className={`${fieldClass} w-16`}
            />
            mm
          </label>
          <select
            value={s.settings.paper}
            onChange={(e) => s.updateSettings({ paper: e.target.value as "A4" | "Letter" })}
            className={fieldClass}
            aria-label={t("paper")}
          >
            <option value="A4">A4</option>
            <option value="Letter">Letter</option>
          </select>
          <Button onClick={downloadPdf}>{t("downloadMarkers")}</Button>
        </div>
        <p className="text-xs opacity-80">{t("markerHelp", { w: Math.round(s.matWidthMm), h: Math.round(s.matHeightMm) })}</p>
      </fieldset>

      <fieldset className="flex flex-col gap-2 border border-gray-400 rounded p-2">
        <legend className="px-1 font-semibold">{t("step2")}</legend>
        <label className="flex items-center gap-2">
          <input type="radio" checked={mode === "markers"} onChange={() => setMode("markers")} />
          {t("modeMarkers")}
        </label>
        <label className="flex items-center gap-2">
          <input type="radio" checked={mode === "clicks"} onChange={() => setMode("clicks")} />
          {t("modeClicks")}
        </label>
        {mode === "clicks" && (
          <div className="text-xs">
            <p>{t("clickHelp", { next: corners[Math.min(clicks.length, 3)] })}</p>
            <Button onClick={() => setClicks([])}>{t("clearClicks")}</Button>
          </div>
        )}
      </fieldset>

      <fieldset className="flex flex-col gap-2 border border-gray-400 rounded p-2">
        <legend className="px-1 font-semibold">{t("step3")}</legend>
        <p className="text-xs">{t("runHelp")}</p>
        <div className="flex gap-2 items-center">
          <Button onClick={run} disabled={!cameraOn || phase === "running"}>
            {phase === "running" ? t("running") : t("runCalibration")}
          </Button>
          {!cameraOn && <span className="text-xs">{t("cameraNeeded")}</span>}
          {phase === "running" && (
            <progress value={progress} max={1} className="w-32" aria-label={t("running")} />
          )}
        </div>
        {phase === "error" && errorKey && (
          <p role="alert" className="text-red-700 dark:text-red-400">
            {t(`error.${errorKey}` as any, { detail: errorDetail, total: MARKER_COUNT })}
          </p>
        )}
      </fieldset>

      {phase === "review" && result && acc && (
        <fieldset className="flex flex-col gap-2 border-2 border-blue-500 rounded p-2">
          <legend className="px-1 font-semibold">{t("review")}</legend>
          <p className="font-semibold">
            {t("estimatedError", { mm: Math.max(0.1, acc.estimatedErrorMm).toFixed(1) })}
          </p>
          <table className="text-xs">
            <tbody>
              {acc.referenceRmsMm !== null && (
                <tr>
                  <td>{t("accReference")}</td>
                  <td>{fmt(acc.referenceRmsMm)} / {fmt(acc.referenceMaxMm)} mm</td>
                </tr>
              )}
              <tr>
                <td>{t("accDots")}</td>
                <td>{fmt(acc.dotRmsMm)} / {fmt(acc.dotMaxMm)} mm</td>
              </tr>
              <tr>
                <td>{t("accLoo")}</td>
                <td>{fmt(acc.looRmsMm)} / {fmt(acc.looMaxMm)} mm</td>
              </tr>
              <tr>
                <td>{t("dotsUsed")}</td>
                <td>{16 - missedDots}/16{mode === "markers" ? `, ${detected} markers` : ""}</td>
              </tr>
            </tbody>
          </table>
          {acc.warnings.map((w) => (
            <p key={w} className="text-xs text-amber-700 dark:text-amber-400">
              {t(`warning.${w}` as any, { mm: acc.extrapolationMm.toFixed(0) })}
            </p>
          ))}
          <p className="text-xs">{t("honesty")}</p>
          <div className="grid grid-cols-[auto_1fr_1fr] gap-1 items-center text-xs">
            {edited.map((p, i) => (
              <div key={i} className="contents">
                <span>{corners[i]}</span>
                {(["x", "y"] as const).map((k) => (
                  <input
                    key={k}
                    type="number"
                    step={0.1}
                    value={p[k]}
                    aria-label={`${corners[i]} ${k}`}
                    onChange={(e) =>
                      setEdited((arr) =>
                        arr.map((q, j) => (j === i ? { ...q, [k]: Number(e.target.value) } : q)),
                      )
                    }
                    className={fieldClass}
                  />
                ))}
              </div>
            ))}
          </div>
          <div className="flex gap-2 flex-wrap">
            <Button onClick={apply} disabled={applied}>
              {applied ? t("applied") : t("apply")}
            </Button>
            <Button onClick={() => setPhase("idle")}>{t("discard")}</Button>
          </div>
          {applied && <p className="text-xs">{t("appliedHelp")}</p>}
        </fieldset>
      )}
      {(applied || phase === "idle") && (
        <div>
          <Button
            onClick={() => {
              if (s.restorePoints()) setApplied(false);
            }}
          >
            {t("restorePrevious")}
          </Button>
        </div>
      )}
    </div>
  );
}
