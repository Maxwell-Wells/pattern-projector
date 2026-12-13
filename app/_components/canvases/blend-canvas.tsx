import { useEffect, useMemo, useRef } from "react";
import Matrix from "ml-matrix";
import { transformPoint } from "@/_lib/geometry";
import {
  MultiProjectorConfig,
  ProjectorProfile,
  allOverlaps,
  regionContains,
  renderBlendMask,
  seamGridPositions,
  tableBounds,
} from "@/_lib/multi-projector";
import { getPtDensity } from "@/_lib/unit";

const MASK_STEP = 4; // screen pixels per mask sample
const SEAM_COLORS = ["#ff4040", "#40ffff", "#40ff40", "#ffff40", "#ff40ff"];

interface Props {
  config: MultiProjectorConfig;
  profile: ProjectorProfile;
  /** Grid points to screen, for this window's own calibration. */
  calibrationTransform: Matrix;
  /** Screen to grid points. */
  perspective: Matrix;
  seamCheck: boolean;
}

/** Black mask that makes this window's share of the overlap (the ramp). */
export function BlendMaskCanvas({
  config,
  profile,
  perspective,
  calibrationTransform,
}: Omit<Props, "seamCheck">) {
  const ref = useRef<HTMLCanvasElement | null>(null);
  const regions = useMemo(
    () => config.profiles.map((p) => p.region),
    [config.profiles],
  );
  const self = config.profiles.findIndex((p) => p.id === profile.id);
  const { blend, unit } = config;

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || self < 0 || regions.length < 2) return;
    const d = getPtDensity(unit);
    const r = profile.region;
    const mask = renderBlendMask(
      window.innerWidth,
      window.innerHeight,
      MASK_STEP,
      (p) => {
        const g = transformPoint(p, perspective);
        return { x: g.x / d + r.x, y: g.y / d + r.y };
      },
      regions,
      self,
      blend,
    );
    canvas.width = mask.width;
    canvas.height = mask.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const img = ctx.createImageData(mask.width, mask.height);
    img.data.set(mask.data);
    ctx.putImageData(img, 0, 0);
  }, [
    regions,
    self,
    blend,
    unit,
    profile.region,
    perspective,
    calibrationTransform,
  ]);

  if (regions.length < 2) return null;
  return (
    <canvas
      ref={ref}
      aria-hidden
      data-testid="blend-mask"
      className="absolute left-0 top-0 w-screen h-screen pointer-events-none z-[20]"
    />
  );
}

/**
 * Seam-check test pattern: each window draws the same crosshair grid in table
 * coordinates, in its own colour. Where the windows agree, the colours add up
 * to white; any offset shows as a coloured double line.
 */
export function SeamCheckCanvas({
  config,
  profile,
  calibrationTransform,
}: Omit<Props, "seamCheck" | "perspective">) {
  const ref = useRef<HTMLCanvasElement | null>(null);
  const index = config.profiles.findIndex((p) => p.id === profile.id);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const d = getPtDensity(config.unit);
    const r = profile.region;
    const color = SEAM_COLORS[Math.max(0, index) % SEAM_COLORS.length];
    const toScreen = (x: number, y: number) =>
      transformPoint(
        { x: (x - r.x) * d, y: (y - r.y) * d },
        calibrationTransform,
      );
    const line = (x0: number, y0: number, x1: number, y1: number) => {
      const a = toScreen(x0, y0);
      const b = toScreen(x1, y1);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    };

    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = color;
    ctx.fillStyle = color;

    // Crosshairs on the shared grid, only inside this window's region.
    const spacing = config.seamGridSpacing;
    const arm = spacing * 0.2;
    const { xs, ys } = seamGridPositions(
      tableBounds(config.profiles.map((p) => p.region)),
      spacing,
    );
    ctx.lineWidth = 2;
    for (const x of xs) {
      for (const y of ys) {
        if (!regionContains(r, { x, y })) continue;
        line(x - arm, y, x + arm, y);
        line(x, y - arm, x, y + arm);
      }
    }

    // Overlap bounds (dashed) and the seam centre line (solid) per neighbour.
    for (const o of allOverlaps(config.profiles)) {
      if (o.a !== profile.id && o.b !== profile.id) continue;
      const g = o.region;
      ctx.lineWidth = 1;
      ctx.setLineDash([6, 6]);
      line(g.x, g.y, g.x, g.y + g.height);
      line(g.x + g.width, g.y, g.x + g.width, g.y + g.height);
      ctx.setLineDash([]);
      ctx.lineWidth = 3;
      const midX = g.x + g.width / 2;
      line(midX, g.y, midX, g.y + g.height);
    }

    // Region outline and label.
    ctx.lineWidth = 2;
    ctx.setLineDash([2, 6]);
    line(r.x, r.y, r.x + r.width, r.y);
    line(r.x + r.width, r.y, r.x + r.width, r.y + r.height);
    line(r.x + r.width, r.y + r.height, r.x, r.y + r.height);
    line(r.x, r.y + r.height, r.x, r.y);
    ctx.setLineDash([]);
    const label = toScreen(r.x + spacing * 0.3, r.y + spacing * 0.9);
    ctx.font = "28px sans-serif";
    ctx.fillText(profile.name, label.x, label.y);
  }, [config, profile, calibrationTransform, index]);

  return (
    <canvas
      ref={ref}
      aria-hidden
      data-testid="seam-check"
      className="absolute left-0 top-0 w-screen h-screen pointer-events-none z-[10]"
    />
  );
}
