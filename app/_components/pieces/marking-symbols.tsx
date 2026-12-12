/**
 * Draws a piece's markings as large, high-contrast symbols (DISP-10) inside
 * the layout-px SVG of the pieces layer. Symbol *sizes* (crosshairs, ticks,
 * text) are scaled up by the symbol scale setting; their *positions* and the
 * geometry that matters (dart legs, buttonhole length, placement lines,
 * pocket outlines) are exact.
 */
import { ReactNode } from "react";
import { Affine, apply, applyAll, toPathData } from "@/_lib/pieces/geometry";
import {
  Marking,
  MarkingSettings,
  NotchParams,
  Piece,
  Pt,
  buttonholeEnds,
  isDone,
  markingAnchor,
  notchShapes,
} from "@/_lib/pieces";

export interface MarkingSymbolsProps {
  /** The displayed piece (already mirrored when flipped). */
  piece: Piece;
  /** Piece-local pt to layout px. */
  matrix: Affine;
  /** Linear part that keeps text upright on the table. */
  uprightLinear: Affine;
  stroke: string;
  fill: string;
  settings: MarkingSettings;
  /** Layout px per millimetre on the table. */
  pxPerMm: number;
  currentId: string | null;
  /** Mark ids to draw (after the view filter). */
  visible: (m: Marking) => boolean;
  highlightColor: string;
}

function linear(m: Affine, v: Pt): Pt {
  return { x: m[0] * v.x + m[2] * v.y, y: m[1] * v.x + m[3] * v.y };
}

export default function MarkingSymbols({
  piece,
  matrix,
  uprightLinear,
  stroke,
  fill,
  settings,
  pxPerMm,
  currentId,
  visible,
  highlightColor,
}: MarkingSymbolsProps) {
  const k = settings.symbolScale;
  const mm = (v: number) => v * pxPerMm;
  const line = mm(0.9 * k);
  const halo = line + mm(1.6);
  const P = (p: Pt) => apply(matrix, p);

  const notchParams: NotchParams = {
    style: settings.notchStyle,
    depth: mm(settings.snipDepthMm),
    allowance: mm(settings.allowanceMm),
    spacing: mm(3 * k),
    triangleWidth: mm(3.5 * k),
    triangleHeight: mm(4 * k),
  };

  /** Stroke with a contrasting halo underneath. */
  function seg(
    key: string,
    a: Pt,
    b: Pt,
    opts: { dash?: string; width?: number; cap?: "butt" | "round" } = {},
  ) {
    const w = opts.width ?? line;
    return (
      <g key={key}>
        <line
          x1={a.x}
          y1={a.y}
          x2={b.x}
          y2={b.y}
          stroke={fill}
          strokeWidth={w + mm(1.6)}
          strokeLinecap={opts.cap ?? "round"}
        />
        <line
          x1={a.x}
          y1={a.y}
          x2={b.x}
          y2={b.y}
          stroke={stroke}
          strokeWidth={w}
          strokeDasharray={opts.dash}
          strokeLinecap={opts.dash ? "butt" : opts.cap ?? "round"}
        />
      </g>
    );
  }

  function crosshair(key: string, c: Pt, r: number, drill: boolean) {
    return (
      <g key={key}>
        <circle
          cx={c.x}
          cy={c.y}
          r={r}
          fill="none"
          stroke={fill}
          strokeWidth={halo}
        />
        <circle
          cx={c.x}
          cy={c.y}
          r={r}
          fill="none"
          stroke={stroke}
          strokeWidth={line}
        />
        {seg(
          `${key}h`,
          { x: c.x - r * 1.6, y: c.y },
          { x: c.x + r * 1.6, y: c.y },
          { width: line * 0.7 },
        )}
        {seg(
          `${key}v`,
          { x: c.x, y: c.y - r * 1.6 },
          { x: c.x, y: c.y + r * 1.6 },
          { width: line * 0.7 },
        )}
        <circle
          cx={c.x}
          cy={c.y}
          r={drill ? mm(1.2 * k) : mm(0.7 * k)}
          fill={stroke}
          stroke={fill}
          strokeWidth={mm(0.5)}
        />
      </g>
    );
  }

  function draw(m: Marking): ReactNode {
    const key = m.id;
    switch (m.type) {
      case "notch": {
        const at = P(m.at);
        const n = linear(matrix, m.normal);
        const shapes = notchShapes(
          { at, normal: n, count: m.count },
          notchParams,
        );
        return (
          <g key={key}>
            {shapes.polygons.map((poly, i) => (
              <polygon
                key={`p${i}`}
                points={poly.map((q) => `${q.x},${q.y}`).join(" ")}
                fill={stroke}
                stroke={fill}
                strokeWidth={mm(0.8)}
                paintOrder="stroke"
              />
            ))}
            {shapes.lines.map((l, i) =>
              seg(`l${i}`, l[0], l[1], { width: line * 1.2, cap: "butt" }),
            )}
            <circle
              cx={at.x}
              cy={at.y}
              r={mm(1.1 * k)}
              fill={stroke}
              stroke={fill}
              strokeWidth={mm(0.5)}
            />
          </g>
        );
      }
      case "dot":
        return crosshair(key, P(m.at), mm(2.8 * k), m.drill);
      case "dart": {
        const a = P(m.legs[0]);
        const b = P(m.legs[1]);
        const c = P(m.point);
        return (
          <g key={key}>
            {seg("a", a, c)}
            {seg("b", b, c)}
            {crosshair("pt", c, mm(2 * k), false)}
            {seg("ta", a, a, { width: mm(2.4 * k) })}
            {seg("tb", b, b, { width: mm(2.4 * k) })}
          </g>
        );
      }
      case "pleat": {
        const f0 = P(m.fold[0]);
        const f1 = P(m.fold[1]);
        const p0 = P(m.placement[0]);
        const p1 = P(m.placement[1]);
        const fm = { x: (f0.x + f1.x) / 2, y: (f0.y + f1.y) / 2 };
        const pm = { x: (p0.x + p1.x) / 2, y: (p0.y + p1.y) / 2 };
        const dx = pm.x - fm.x;
        const dy = pm.y - fm.y;
        const l = Math.hypot(dx, dy) || 1;
        const u = { x: dx / l, y: dy / l };
        const w = { x: -u.y, y: u.x };
        const head = mm(3 * k);
        const tip = pm;
        const base = { x: tip.x - u.x * head, y: tip.y - u.y * head };
        return (
          <g key={key}>
            {seg("f", f0, f1, { width: line * 1.2 })}
            {seg("p", p0, p1, { dash: `${mm(5)} ${mm(3)}` })}
            {seg("d", fm, base, { width: line * 0.8 })}
            <polygon
              points={`${tip.x},${tip.y} ${base.x + w.x * head * 0.6},${base.y + w.y * head * 0.6} ${base.x - w.x * head * 0.6},${base.y - w.y * head * 0.6}`}
              fill={stroke}
              stroke={fill}
              strokeWidth={mm(0.6)}
              paintOrder="stroke"
            />
            {m.kind === "tuck" && seg("t", f0, f0, { width: mm(2.4 * k) })}
          </g>
        );
      }
      case "buttonhole": {
        const [a, b] = buttonholeEnds(m).map(P);
        const d = { x: b.x - a.x, y: b.y - a.y };
        const l = Math.hypot(d.x, d.y) || 1;
        const w = { x: (-d.y / l) * mm(2.5 * k), y: (d.x / l) * mm(2.5 * k) };
        return (
          <g key={key}>
            {seg("l", a, b, { width: line * 1.2, cap: "butt" })}
            {seg(
              "e1",
              { x: a.x - w.x, y: a.y - w.y },
              { x: a.x + w.x, y: a.y + w.y },
              { cap: "butt" },
            )}
            {seg(
              "e2",
              { x: b.x - w.x, y: b.y - w.y },
              { x: b.x + w.x, y: b.y + w.y },
              { cap: "butt" },
            )}
          </g>
        );
      }
      case "pocket": {
        const pts = applyAll(matrix, m.points);
        const d = toPathData(pts);
        return (
          <g key={key}>
            <path
              d={d}
              fill="none"
              stroke={fill}
              strokeWidth={line + mm(1.6)}
            />
            <path
              d={d}
              fill="none"
              stroke={stroke}
              strokeWidth={line}
              strokeDasharray={`${mm(6)} ${mm(3)}`}
            />
            {pts.map((q, i) => crosshair(`c${i}`, q, mm(1.8 * k), false))}
          </g>
        );
      }
      case "placement": {
        const a = P(m.line[0]);
        const b = P(m.line[1]);
        const d = { x: b.x - a.x, y: b.y - a.y };
        const l = Math.hypot(d.x, d.y) || 1;
        const w = { x: (-d.y / l) * mm(2.5 * k), y: (d.x / l) * mm(2.5 * k) };
        return (
          <g key={key}>
            {seg("l", a, b, { dash: `${mm(6)} ${mm(3)}` })}
            {seg(
              "e1",
              { x: a.x - w.x, y: a.y - w.y },
              { x: a.x + w.x, y: a.y + w.y },
            )}
            {seg(
              "e2",
              { x: b.x - w.x, y: b.y - w.y },
              { x: b.x + w.x, y: b.y + w.y },
            )}
          </g>
        );
      }
      case "fold": {
        const a = P(m.line[0]);
        const b = P(m.line[1]);
        return seg(key, a, b, {
          dash: `${mm(10)} ${mm(2)} ${mm(2)} ${mm(2)}`,
          width: line * 1.2,
        });
      }
      case "text": {
        const at = P(m.at);
        const size = mm(5 * k);
        const lt = [...uprightLinear.slice(0, 4), at.x, at.y].join(",");
        return (
          <g key={key} transform={`matrix(${lt})`}>
            <text
              textAnchor="middle"
              fontFamily="sans-serif"
              fontWeight="bold"
              fontSize={size}
              y={size * 0.35}
              fill={stroke}
              stroke={fill}
              strokeWidth={size * 0.18}
              paintOrder="stroke"
            >
              {m.text}
            </text>
          </g>
        );
      }
    }
  }

  const marks = (piece.markings ?? []).filter(visible);
  return (
    <g>
      {marks.map((m) => (
        <g key={m.id} opacity={isDone(piece, m.id) ? 0.3 : 1}>
          {draw(m)}
        </g>
      ))}
      {marks
        .filter((m) => m.id === currentId)
        .map((m) => {
          const c = P(markingAnchor(m));
          const r = mm(9 * k);
          return (
            <g key={`cur-${m.id}`}>
              <circle
                cx={c.x}
                cy={c.y}
                r={r}
                fill="none"
                stroke={fill}
                strokeWidth={mm(2.4)}
              />
              <circle
                cx={c.x}
                cy={c.y}
                r={r}
                fill="none"
                stroke={highlightColor}
                strokeWidth={mm(1.2)}
                strokeDasharray={`${mm(3)} ${mm(2)}`}
              >
                <animate
                  attributeName="stroke-dashoffset"
                  from="0"
                  to={mm(5)}
                  dur="1s"
                  repeatCount="indefinite"
                />
              </circle>
            </g>
          );
        })}
    </g>
  );
}
