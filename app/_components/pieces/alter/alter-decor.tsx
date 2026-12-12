"use client";

/**
 * SVG decorations for alterations, drawn in layout px inside the pieces
 * layer: markings (notches, darts, gaps, gathers) of every piece, and for the
 * selected piece the original outline, the preview of the pending result,
 * picked points and highlighted seam edges.
 */
import { ReactNode } from "react";
import { useAlterUi } from "@/_hooks/use-alter-ui";
import { Affine, apply, applyAll, toPathData } from "@/_lib/pieces/geometry";
import {
  Mark,
  Piece,
  Pt,
  isGeometryAltered,
  originalOutline,
} from "@/_lib/pieces";
import { chainBetween, nearestBoundary } from "@/_lib/pieces/alter/chord";

const PREVIEW_COLOR = "#16a34a";
const PICK_COLOR = "#9333ea";

function inwardNormal(outline: Pt[], p: Pt): Pt {
  const q = nearestBoundary(outline, p);
  const a = outline[q.edge];
  const b = outline[(q.edge + 1) % outline.length];
  let n = { x: -(b.y - a.y), y: b.x - a.x };
  const l = Math.hypot(n.x, n.y) || 1;
  n = { x: n.x / l, y: n.y / l };
  const cx = outline.reduce((s, o) => s + o.x, 0) / outline.length;
  const cy = outline.reduce((s, o) => s + o.y, 0) / outline.length;
  if (n.x * (cx - q.pt.x) + n.y * (cy - q.pt.y) < 0) n = { x: -n.x, y: -n.y };
  return n;
}

export function MarksDecor({
  piece,
  matrix,
  stroke,
  fill,
}: {
  piece: Piece;
  matrix: Affine;
  stroke: string;
  fill: string;
}) {
  const marks = piece.marks ?? [];
  if (marks.length === 0) return null;
  const tm = (p: Pt) => apply(matrix, p);
  const el: ReactNode[] = [];
  marks.forEach((m: Mark) => {
    const key = m.id;
    switch (m.kind) {
      case "notch": {
        const n = inwardNormal(piece.outline, m.at);
        const len = 10 / 2.54; // 10 mm in pt
        const a = tm(m.at);
        const b = tm({ x: m.at.x + n.x * len, y: m.at.y + n.y * len });
        el.push(
          <g key={key}>
            <line
              x1={a.x}
              y1={a.y}
              x2={b.x}
              y2={b.y}
              stroke={fill}
              strokeWidth={8}
            />
            <line
              x1={a.x}
              y1={a.y}
              x2={b.x}
              y2={b.y}
              stroke={stroke}
              strokeWidth={4}
            />
          </g>,
        );
        break;
      }
      case "point": {
        const a = tm(m.at);
        el.push(
          <g key={key}>
            <circle
              cx={a.x}
              cy={a.y}
              r={6}
              fill={fill}
              stroke={stroke}
              strokeWidth={2}
            />
            <circle cx={a.x} cy={a.y} r={2} fill={stroke} />
          </g>,
        );
        break;
      }
      case "line": {
        const a = tm(m.a);
        const b = tm(m.b);
        el.push(
          <line
            key={key}
            x1={a.x}
            y1={a.y}
            x2={b.x}
            y2={b.y}
            stroke={stroke}
            strokeWidth={2}
            strokeDasharray="12 5 2 5"
          />,
        );
        break;
      }
      case "dart":
      case "gap": {
        const ap = tm(m.apex);
        const a = tm(m.a);
        const b = tm(m.b);
        el.push(
          <polyline
            key={key}
            points={`${a.x},${a.y} ${ap.x},${ap.y} ${b.x},${b.y}`}
            fill="none"
            stroke={stroke}
            strokeWidth={m.kind === "dart" ? 3 : 2}
            strokeDasharray={m.kind === "dart" ? undefined : "3 6"}
            strokeLinejoin="round"
          />,
        );
        break;
      }
      case "gather": {
        const chain = chainBetween(
          piece.outline,
          nearestBoundary(piece.outline, m.a),
          nearestBoundary(piece.outline, m.b),
        );
        el.push(
          <polyline
            key={key}
            points={applyAll(matrix, chain)
              .map((p) => `${p.x},${p.y}`)
              .join(" ")}
            fill="none"
            stroke={stroke}
            strokeWidth={7}
            strokeDasharray="1 7"
            strokeLinecap="round"
          />,
        );
        break;
      }
    }
  });
  return <g>{el}</g>;
}

export function AlterDecor({
  piece,
  matrix,
}: {
  piece: Piece;
  matrix: Affine;
}) {
  const ui = useAlterUi();
  const parts: ReactNode[] = [];
  const altered = isGeometryAltered(piece);
  if (altered && ui.showOriginal) {
    parts.push(
      <path
        key="orig"
        d={toPathData(applyAll(matrix, originalOutline(piece)))}
        fill="none"
        stroke={PICK_COLOR}
        strokeWidth={2}
        strokeDasharray="2 7"
        strokeLinecap="round"
        opacity={0.8}
      />,
    );
  }
  if (ui.pieceId === piece.id) {
    if (ui.preview) {
      parts.push(
        <path
          key="preview"
          d={toPathData(applyAll(matrix, ui.preview.outline))}
          fill="rgba(22,163,74,0.12)"
          stroke={PREVIEW_COLOR}
          strokeWidth={3}
          strokeDasharray="14 5"
        />,
      );
    }
    ui.picks.forEach((p, i) => {
      const a = apply(matrix, p);
      parts.push(
        <g key={`pick${i}`}>
          <circle
            cx={a.x}
            cy={a.y}
            r={9}
            fill={PICK_COLOR}
            stroke="#fff"
            strokeWidth={2}
          />
          <text
            x={a.x}
            y={a.y + 4}
            textAnchor="middle"
            fontSize={12}
            fontWeight="bold"
            fill="#fff"
          >
            {i + 1}
          </text>
        </g>,
      );
    });
    if (ui.picks.length >= 2) {
      const pts = ui.picks.map((p) => apply(matrix, p));
      parts.push(
        <polyline
          key="pickline"
          points={pts.map((p) => `${p.x},${p.y}`).join(" ")}
          fill="none"
          stroke={PICK_COLOR}
          strokeWidth={2}
          strokeDasharray="4 4"
        />,
      );
    }
  }
  ui.highlights
    .filter((h) => h.pieceId === piece.id)
    .forEach((h, i) => {
      parts.push(
        <polyline
          key={`hl${i}`}
          points={applyAll(matrix, h.chain)
            .map((p) => `${p.x},${p.y}`)
            .join(" ")}
          fill="none"
          stroke={h.color ?? PREVIEW_COLOR}
          strokeWidth={7}
          strokeLinecap="round"
          opacity={0.7}
        />,
      );
    });
  return <g>{parts}</g>;
}
