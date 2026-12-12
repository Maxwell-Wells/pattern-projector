import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { CamButton as Button } from "./camera-button";
import { CameraSession, captureDark, captureDot } from "./camera-session";
import { PreviewState } from "./camera-preview";
import {
  DriftReport,
  cameraToTableFromMarkers,
  makeDriftReference,
  projectorCornerErrors,
} from "@/_lib/camera/drift";
import { applyH, fitHomography, invertH } from "@/_lib/camera/homography";
import { matCorners } from "@/_lib/camera/calibration-solver";
import { DetectedMarker } from "@/_lib/camera/markers";
import { Point } from "@/_lib/point";

export function DriftTab({
  s,
  setPreview,
  fieldClass,
  report,
  setReport,
}: {
  s: CameraSession;
  setPreview: (p: PreviewState) => void;
  fieldClass: string;
  report: DriftReport | null;
  setReport: (r: DriftReport | null) => void;
}) {
  const t = useTranslations("Camera");
  const [busy, setBusy] = useState(false);
  const [projErrors, setProjErrors] = useState<number[] | null>(null);
  const [proposal, setProposal] = useState<Point[] | null>(null);
  const [msg, setMsg] = useState("");
  const ref = s.reference;
  const on = s.camera.status === "on";

  useEffect(() => {
    setPreview({ shapes: [] });
  }, [setPreview]);

  async function projectorCheck() {
    if (!ref) return;
    s.cancelRef.current = false;
    setBusy(true);
    setMsg("");
    setProjErrors(null);
    setProposal(null);
    try {
      const dark = await captureDark(s);
      if (!dark) return;
      const markers: DetectedMarker[] = await s.vision.run("markers", { gray: dark });
      if (markers.length < 3) {
        setMsg(t("driftNeedMarkers"));
        return;
      }
      const hct = cameraToTableFromMarkers(markers, ref.layout);
      if (!hct) {
        setMsg(t("driftNeedMarkers"));
        return;
      }
      const expected = matCorners(s.matWidthMm, s.matHeightMm);
      const seen: Point[] = [];
      for (const p of s.points) {
        const r = await captureDot(s, p, dark);
        if (r === null) return;
        if (!r.ok) {
          setMsg(t("driftDotLost"));
          return;
        }
        seen.push(r.dot.centroid);
      }
      s.setOverlay(null);
      const e = projectorCornerErrors(hct, seen, expected);
      setProjErrors(e.errorsMm);
      // Quick re-registration proposal: shift each corner by the table-space error,
      // converted to page pixels with the current calibration.
      const hst = fitHomography(s.points, expected);
      const hts = invertH(hst);
      const measured = seen.map((c) => applyH(hct, c));
      setProposal(
        s.points.map((p, i) => {
          const d = applyH(hts, expected[i]);
          const m = applyH(hts, measured[i]);
          return { x: p.x + (d.x - m.x), y: p.y + (d.y - m.y) };
        }),
      );
    } catch (e) {
      setMsg(String(e));
    } finally {
      s.setOverlay(null);
      setBusy(false);
    }
  }

  async function reReference() {
    const gray = s.camera.grabGray();
    if (!gray || !ref) return;
    const markers = await s.vision.run("markers", { gray });
    const h = cameraToTableFromMarkers(markers, ref.layout);
    if (markers.length < 3 || !h) {
      setMsg(t("driftNeedMarkers"));
      return;
    }
    s.setReference(makeDriftReference(markers, ref.layout, h, gray.width, gray.height));
    setReport(null);
    setMsg(t("referenceSaved"));
  }

  const worst = projErrors ? Math.max(...projErrors) : 0;
  return (
    <div className="flex flex-col gap-3 text-sm">
      <p>{t("driftIntro")}</p>
      {!ref ? (
        <p className="text-amber-700 dark:text-amber-400">{t("noReference")}</p>
      ) : (
        <p className="text-xs">
          {t("referenceInfo", {
            date: new Date(ref.savedAt).toLocaleString(),
            n: ref.markers.length,
          })}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => s.runPassiveDriftCheck()} disabled={!on || !ref || busy}>
          {t("checkDrift")}
        </Button>
        <Button onClick={projectorCheck} disabled={!on || !ref || busy}>
          {t("checkProjector")}
        </Button>
        <Button onClick={reReference} disabled={!on || !ref || busy}>
          {t("resetReference")}
        </Button>
      </div>
      <p className="text-xs opacity-80">{t("projectorCheckHelp")}</p>
      {msg && <p role="status">{msg}</p>}
      {report && (
        <div role="status" className="border rounded p-2">
          <p className="font-semibold">
            {report.status === "ok"
              ? t("driftOk", { mm: report.maxShiftMm.toFixed(2) })
              : report.status === "unknown"
                ? t("driftUnknown")
                : t("driftWarn", { mm: report.maxShiftMm.toFixed(2) })}
          </p>
          <ul className="text-xs list-disc ml-4">
            {report.shifts.map((m) => (
              <li key={m.id}>
                {t("markerShift", {
                  id: m.id,
                  dx: m.dxMm.toFixed(2),
                  dy: m.dyMm.toFixed(2),
                  mm: m.shiftMm.toFixed(2),
                })}
              </li>
            ))}
            {report.missing.length > 0 && (
              <li>{t("markersMissing", { ids: report.missing.join(", ") })}</li>
            )}
          </ul>
          {report.rigid && (
            <p className="text-xs">
              {t("rigid", {
                x: report.rigid.txMm.toFixed(2),
                y: report.rigid.tyMm.toFixed(2),
                deg: report.rigid.rotationDeg.toFixed(2),
              })}
            </p>
          )}
          <p className="text-xs opacity-80">{t("driftCaveat")}</p>
        </div>
      )}
      {projErrors && (
        <div role="status" className="border rounded p-2">
          <p className="font-semibold">
            {worst > s.settings.driftThresholdMm
              ? t("projectorWarn", { mm: worst.toFixed(2) })
              : t("projectorOk", { mm: worst.toFixed(2) })}
          </p>
          <p className="text-xs">
            {["TL", "TR", "BR", "BL"].map((c, i) => `${c} ${projErrors[i].toFixed(2)} mm`).join(", ")}
          </p>
          {proposal && worst > s.settings.driftThresholdMm && (
            <div className="mt-1">
              <p className="text-xs">{t("reregisterHelp")}</p>
              <Button
                onClick={() => {
                  s.applyPoints(proposal);
                  setProposal(null);
                  setMsg(t("reregistered"));
                }}
              >
                {t("reregister")}
              </Button>
            </div>
          )}
        </div>
      )}
      <fieldset className="border border-gray-400 rounded p-2 flex flex-col gap-2">
        <legend className="px-1">{t("idleSettings")}</legend>
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={s.settings.idleCheck}
            onChange={(e) => s.updateSettings({ idleCheck: e.target.checked })}
          />
          {t("idleCheck")}
        </label>
        <label className="flex items-center gap-2">
          {t("idleEvery")}
          <input
            type="number"
            min={1}
            max={120}
            value={s.settings.idleMinutes}
            onChange={(e) => s.updateSettings({ idleMinutes: Math.max(1, Number(e.target.value) || 5) })}
            className={`${fieldClass} w-16`}
          />
          {t("minutes")}
        </label>
        <label className="flex items-center gap-2">
          {t("threshold")}
          <input
            type="number"
            min={0.2}
            step={0.1}
            value={s.settings.driftThresholdMm}
            onChange={(e) => s.updateSettings({ driftThresholdMm: Math.max(0.2, Number(e.target.value) || 1) })}
            className={`${fieldClass} w-16`}
          />
          mm
        </label>
      </fieldset>
    </div>
  );
}
