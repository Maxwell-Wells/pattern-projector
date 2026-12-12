import { useTransformContext } from "@/_hooks/use-transform-context";
import { transformPoint } from "@/_lib/geometry";
import { Point } from "@/_lib/point";
import { inverse, Matrix } from "ml-matrix";
import { useEffect } from "react";

/** Screen pixels within which a click picks a line. */
const PICK_TOLERANCE_PX = 12;

/**
 * Transparent overlay that turns clicks on the projection into pattern
 * coordinates: used to pick a line's style and to click test square corners.
 * It never moves the pattern.
 */
export default function PatternPicker({
  active,
  calibrationTransform,
  markers,
  markerColor,
  onPick,
  onCancel,
}: {
  active: boolean;
  calibrationTransform: Matrix;
  /** Pattern points to mark (e.g. corners clicked so far). */
  markers: Point[];
  markerColor: string;
  /** Pattern point, and the pick tolerance in pattern units. */
  onPick: (p: Point, tolerance: number) => void;
  onCancel: () => void;
}) {
  const transform = useTransformContext();
  const patternToClient = calibrationTransform.mmul(transform);

  useEffect(() => {
    if (!active) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCancel();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [active, onCancel]);

  if (!active && markers.length === 0) return null;

  function handlePointerDown(e: React.PointerEvent) {
    e.preventDefault();
    e.stopPropagation();
    const clientToPattern = inverse(patternToClient);
    const client = { x: e.clientX, y: e.clientY };
    const p = transformPoint(client, clientToPattern);
    // Convert the screen tolerance to pattern units around this point.
    const q = transformPoint(
      { x: client.x + PICK_TOLERANCE_PX, y: client.y },
      clientToPattern,
    );
    onPick(p, Math.hypot(q.x - p.x, q.y - p.y));
  }

  const clientMarkers = markers.map((m) => transformPoint(m, patternToClient));

  return (
    <div
      className={`absolute inset-0 w-screen h-screen ${active ? "cursor-crosshair z-[5]" : "pointer-events-none"}`}
      onPointerDown={active ? handlePointerDown : undefined}
    >
      <svg className="absolute inset-0 w-full h-full pointer-events-none">
        {clientMarkers.map((m, i) => (
          <g key={i} stroke={markerColor} strokeWidth={1.5} fill="none">
            <circle cx={m.x} cy={m.y} r={10} />
            <line x1={m.x - 16} y1={m.y} x2={m.x + 16} y2={m.y} />
            <line x1={m.x} y1={m.y - 16} x2={m.x} y2={m.y + 16} />
          </g>
        ))}
      </svg>
    </div>
  );
}
