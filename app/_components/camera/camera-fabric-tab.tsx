import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { CamButton as Button } from "./camera-button";
import { CameraSession, captureDark } from "./camera-session";
import { PreviewState } from "./camera-preview";
import {
  ContrastSuggestion,
  FabricSample,
  LINE_COLOURS,
  LineColourName,
  sampleFabric,
  suggestLineColour,
} from "@/_lib/camera/contrast";
import { applyH, invertH } from "@/_lib/camera/homography";
import { matCorners } from "@/_lib/camera/calibration-solver";

export function FabricTab({
  s,
  setPreview,
}: {
  s: CameraSession;
  setPreview: (p: PreviewState) => void;
}) {
  const t = useTranslations("Camera");
  const [sample, setSample] = useState<FabricSample | null>(null);
  const [sugg, setSugg] = useState<ContrastSuggestion | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  useEffect(() => setPreview({ shapes: [] }), [setPreview]);

  async function measure() {
    s.cancelRef.current = false;
    setBusy(true);
    setMsg("");
    try {
      const dark = await captureDark(s); // projector black
      if (!dark) return;
      const f = s.camera.grab();
      s.setOverlay(null);
      if (!f) return;
      let region = null;
      if (s.reference) {
        const inv = invertH(s.reference.cameraToTable);
        const w = s.matWidthMm;
        const h = s.matHeightMm;
        // the middle 80% of the mat, mapped into the camera image
        region = matCorners(w, h).map((p) =>
          applyH(inv, { x: w / 2 + (p.x - w / 2) * 0.8, y: h / 2 + (p.y - h / 2) * 0.8 }),
        );
      } else {
        const { width: w, height: h } = f;
        region = [
          { x: w * 0.25, y: h * 0.25 },
          { x: w * 0.75, y: h * 0.25 },
          { x: w * 0.75, y: h * 0.75 },
          { x: w * 0.25, y: h * 0.75 },
        ];
        setMsg(t("fabricCentre"));
      }
      const smp = sampleFabric(f.rgba, f.width, f.height, region);
      if (!smp) {
        setMsg(t("fabricFailed"));
        return;
      }
      setSample(smp);
      setSugg(suggestLineColour(smp));
    } finally {
      s.setOverlay(null);
      setBusy(false);
    }
  }

  function apply(c: LineColourName) {
    s.setLineColour(c);
  }

  return (
    <div className="flex flex-col gap-3 text-sm">
      <p>{t("fabricIntro")}</p>
      <div className="flex gap-2 flex-wrap">
        <Button onClick={measure} disabled={s.camera.status !== "on" || busy}>
          {busy ? t("running") : t("sampleFabric")}
        </Button>
        {s.lineColour && (
          <Button onClick={() => s.setLineColour(null)}>{t("clearColour")}</Button>
        )}
      </div>
      {msg && <p className="text-xs">{msg}</p>}
      {sample && sugg && (
        <div className="flex flex-col gap-2">
          <div className="flex items-center gap-2">
            <span
              className="inline-block w-10 h-10 border border-black dark:border-white"
              style={{ background: `rgb(${sample.rgb.join(",")})` }}
              aria-hidden
            />
            <span>{t("fabricColour", { rgb: sample.rgb.join(", ") })}</span>
          </div>
          <p className="font-semibold">{t(`colour.${sugg.best}` as any)}: {t("suggested")}</p>
          <ul className="flex flex-wrap gap-2">
            {sugg.ranking.map((r) => (
              <li key={r.colour}>
                <button
                  type="button"
                  onClick={() => apply(r.colour)}
                  className="flex items-center gap-1 border border-black dark:border-white rounded px-2 py-1"
                >
                  <span
                    className="inline-block w-4 h-4 border border-gray-500"
                    style={{ background: LINE_COLOURS[r.colour].hex }}
                    aria-hidden
                  />
                  {t(`colour.${r.colour}` as any)} ({r.score.toFixed(0)})
                </button>
              </li>
            ))}
          </ul>
          {sugg.busy && <p className="text-xs text-amber-700 dark:text-amber-400">{t("busy")}</p>}
          {sugg.lightFabric && <p className="text-xs text-amber-700 dark:text-amber-400">{t("lightFabric")}</p>}
          <p className="text-xs opacity-80">{t("fabricCaveat")}</p>
        </div>
      )}
      {s.lineColour && <p className="text-xs">{t("colourActive", { colour: t(`colour.${s.lineColour}` as any) })}</p>}
    </div>
  );
}
