import { CameraApi } from "@/_hooks/use-camera";
import { Point } from "@/_lib/point";
import { MouseEvent } from "react";

export interface PreviewShape {
  kind: "poly" | "cross" | "label";
  points: Point[];
  text?: string;
  color?: string;
}

export function CameraPreview({
  camera,
  shapes = [],
  onPick,
  label,
}: {
  camera: CameraApi;
  shapes?: PreviewShape[];
  /** Called with the clicked point in camera pixels. */
  onPick?: (p: Point) => void;
  label: string;
}) {
  const w = camera.size?.width ?? 1280;
  const h = camera.size?.height ?? 720;

  function handle(e: MouseEvent<SVGSVGElement>) {
    if (!onPick) return;
    const r = e.currentTarget.getBoundingClientRect();
    onPick({
      x: ((e.clientX - r.left) / r.width) * w,
      y: ((e.clientY - r.top) / r.height) * h,
    });
  }

  const sw = w / 200;
  return (
    <div
      className="relative w-full bg-black"
      style={{ aspectRatio: `${w} / ${h}` }}
    >
      <video
        ref={camera.videoRef}
        className="absolute inset-0 w-full h-full"
        muted
        playsInline
        aria-label={label}
      />
      <svg
        viewBox={`0 0 ${w} ${h}`}
        className={`absolute inset-0 w-full h-full ${onPick ? "cursor-crosshair" : ""}`}
        onClick={handle}
      >
        {shapes.map((s, i) => {
          const color = s.color ?? "#00ff66";
          if (s.kind === "poly") {
            return (
              <polygon
                key={i}
                points={s.points.map((p) => `${p.x},${p.y}`).join(" ")}
                fill="none"
                stroke={color}
                strokeWidth={sw}
              />
            );
          }
          if (s.kind === "cross") {
            const p = s.points[0];
            const r = sw * 5;
            return (
              <g key={i} stroke={color} strokeWidth={sw}>
                <line x1={p.x - r} y1={p.y} x2={p.x + r} y2={p.y} />
                <line x1={p.x} y1={p.y - r} x2={p.x} y2={p.y + r} />
              </g>
            );
          }
          const p = s.points[0];
          return (
            <text
              key={i}
              x={p.x + sw * 3}
              y={p.y - sw * 3}
              fill={color}
              fontSize={sw * 8}
              fontFamily="sans-serif"
            >
              {s.text}
            </text>
          );
        })}
      </svg>
    </div>
  );
}

/** What a tab wants drawn on, and clicks routed from, the shared camera preview. */
export interface PreviewState {
  shapes: PreviewShape[];
  onPick?: (p: Point) => void;
}
