import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { CameraSession } from "./camera-session";
import { PreviewState } from "./camera-preview";
import {
  ButtonMonitor,
  createButtonMonitor,
  quadSamples,
  stepButtonMonitor,
} from "@/_lib/camera/button-detect";
import { applyH, composeH, fitHomography, invertH } from "@/_lib/camera/homography";
import { matCorners } from "@/_lib/camera/calibration-solver";
import { Point } from "@/_lib/point";
import { strokeColor } from "@/_lib/display-settings";
import { Theme } from "@/_lib/display-settings";

export type ButtonAction = "drift" | "theme" | "hide";
const ACTIONS: ButtonAction[] = ["drift", "theme", "hide"];

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export function buttonRects(sw: number, sh: number): Rect[] {
  const w = Math.min(sw * 0.2, 240);
  const h = sh * 0.09;
  const gap = w * 0.25;
  const total = ACTIONS.length * w + (ACTIONS.length - 1) * gap;
  const x0 = (sw - total) / 2;
  return ACTIONS.map((_, i) => ({ x: x0 + i * (w + gap), y: sh * 0.89, w, h }));
}

/** Projects the buttons and watches them. Rendered whenever enabled, even with the panel closed. */
export function ProjectedButtons({
  s,
  theme,
  onHide,
}: {
  s: CameraSession;
  theme: Theme;
  onHide: () => void;
}) {
  const t = useTranslations("Camera");
  const [size, setSize] = useState({ w: window.innerWidth, h: window.innerHeight });
  const [progress, setProgress] = useState<number[]>(ACTIONS.map(() => 0));
  const monitorRef = useRef<ButtonMonitor | null>(null);
  const sRef = useRef(s);
  sRef.current = s;
  const hct = s.reference?.cameraToTable ?? null;

  useEffect(() => {
    const f = () => setSize({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener("resize", f);
    return () => window.removeEventListener("resize", f);
  }, []);

  const rects = useMemo(() => buttonRects(size.w, size.h), [size]);
  const pointsKey = s.points.map((p) => `${p.x},${p.y}`).join("|");

  useEffect(() => {
    if (!hct || s.points.length !== 4) return;
    try {
      const hs2t = fitHomography(s.points, matCorners(s.matWidthMm, s.matHeightMm));
      const hs2c = composeH(invertH(hct), hs2t);
      monitorRef.current = createButtonMonitor(
        rects.map((r, i) => ({
          id: ACTIONS[i],
          samples: quadSamples(
            [
              { x: r.x, y: r.y },
              { x: r.x + r.w, y: r.y },
              { x: r.x + r.w, y: r.y + r.h },
              { x: r.x, y: r.y + r.h },
            ].map((p) => applyH(hs2c, p)) as Point[],
            6,
          ),
        })),
      );
    } catch {
      monitorRef.current = null;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hct, pointsKey, rects]);

  useEffect(() => {
    const id = setInterval(() => {
      const m = monitorRef.current;
      const cur = sRef.current;
      if (!m || cur.camera.status !== "on") return;
      const g = cur.camera.grabGray();
      if (!g) return;
      const now = performance.now();
      const step = stepButtonMonitor(m, g, now);
      setProgress(
        m.coveredSince.map((c) => (c === null ? 0 : Math.min(1, (now - c) / m.options.dwellMs))),
      );
      for (const fired of step.fired) {
        if (fired === "drift") cur.runPassiveDriftCheck();
        else if (fired === "theme") cur.cycleTheme();
        else if (fired === "hide") onHide();
      }
    }, 150);
    return () => clearInterval(id);
  }, [onHide]);

  const colour = strokeColor(theme);
  return (
    <div className="fixed inset-0 z-30 pointer-events-none" aria-hidden>
      {rects.map((r, i) => (
        <div
          key={i}
          className="absolute flex items-center justify-center font-bold text-center"
          style={{
            left: r.x,
            top: r.y,
            width: r.w,
            height: r.h,
            border: `4px solid ${colour}`,
            color: colour,
            fontSize: r.h * 0.32,
            background: `linear-gradient(to right, ${colour}55 ${progress[i] * 100}%, transparent ${progress[i] * 100}%)`,
          }}
        >
          {t(`button.${ACTIONS[i]}` as any)}
        </div>
      ))}
    </div>
  );
}

export function ButtonsTab({
  s,
  enabled,
  setEnabled,
  setPreview,
}: {
  s: CameraSession;
  enabled: boolean;
  setEnabled: (b: boolean) => void;
  setPreview: (p: PreviewState) => void;
}) {
  const t = useTranslations("Camera");
  useEffect(() => setPreview({ shapes: [] }), [setPreview]);
  const rects = buttonRects(window.innerWidth, window.innerHeight);
  const xs = s.points.map((p) => p.x);
  const ys = s.points.map((p) => p.y);
  const overlaps =
    s.points.length === 4 &&
    rects.some(
      (r) =>
        r.x < Math.max(...xs) && r.x + r.w > Math.min(...xs) && r.y < Math.max(...ys) && r.y + r.h > Math.min(...ys),
    );
  return (
    <div className="flex flex-col gap-3 text-sm">
      <p>{t("buttonsIntro")}</p>
      {!s.reference && <p className="text-amber-700 dark:text-amber-400">{t("buttonsNeedReference")}</p>}
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          checked={enabled}
          disabled={!s.reference || s.camera.status !== "on"}
          onChange={(e) => setEnabled(e.target.checked)}
        />
        {t("buttonsEnable")}
      </label>
      {overlaps && enabled && <p className="text-xs text-amber-700 dark:text-amber-400">{t("buttonsOverlap")}</p>}
      <p className="text-xs opacity-80">{t("buttonsSafety")}</p>
    </div>
  );
}
