"use client";

/**
 * Draws seam allowances on the projection, in layout px inside the pieces
 * SVG: cut line and seam line in distinct styles (DISP-04: dash pattern and
 * width, never colour alone), edge numbers while editing, darts, internal
 * marks (pocket placement, roll line, pad-stitching rows) and the truing view.
 */
import { ReactNode } from "react";
import { usePieces } from "@/_hooks/use-pieces";
import { useSeams } from "@/_hooks/use-seams";
import { Affine, apply, applyAll, toPathData } from "@/_lib/pieces/geometry";
import {
  LineStyle,
  Piece,
  PT_TO_PX,
  formatLength,
  padStitchRows,
  pieceMatrix,
  pointAtLength,
  polylineLength,
  seamLineStyles,
  truingView,
} from "@/_lib/pieces";
import { CM } from "@/_lib/unit";
import { usePiecesT } from "./piece-text";

const SELECT_COLOR = "#9333ea";
/** Truing window: 3 inches of curve each side of the joint, layout px. */
export const TRUING_WINDOW = 216 * PT_TO_PX;

function polyline(pts: { x: number; y: number }[]): string {
  return pts.map((p) => `${p.x},${p.y}`).join(" ");
}

function StyledPath({
  d,
  style,
  stroke,
  fill,
}: {
  d: string;
  style: LineStyle;
  stroke: string;
  fill: string;
}) {
  return (
    <g>
      <path
        d={d}
        fill="none"
        stroke={fill}
        strokeWidth={style.halo}
        strokeLinejoin="round"
      />
      <path
        d={d}
        fill="none"
        stroke={stroke}
        strokeWidth={style.width}
        strokeDasharray={style.dash ?? undefined}
        strokeLinejoin="miter"
      />
    </g>
  );
}

/** Builds the truing view for the current truing state, or null. */
export function useTruingView() {
  const pieces = usePieces();
  const seams = useSeams();
  const tr = seams.truing;
  if (!tr) return null;
  const a = pieces.pieces.find((p) => p.id === tr.aId);
  const b = pieces.pieces.find((p) => p.id === tr.bId);
  const ga = a && seams.geometry.get(a.id);
  const gb = b && seams.geometry.get(b.id);
  if (!a || !b || !ga || !gb) return null;
  return truingView({
    a: {
      id: a.id,
      matrix: pieceMatrix(a, pieces.patternScale),
      geometry: { ...ga, outline: a.outline },
    },
    b: {
      id: b.id,
      matrix: pieceMatrix(b, pieces.patternScale),
      geometry: { ...gb, outline: b.outline },
    },
    aEdge: tr.aEdge,
    bEdge: tr.bEdge,
    jointA: tr.jointA,
    alternate: tr.alternate,
    window: TRUING_WINDOW,
  });
}

export default function SeamOverlay({
  stroke,
  fill,
}: {
  stroke: string;
  fill: string;
}) {
  const pieces = usePieces();
  const seams = useSeams();
  const t = usePiecesT();
  const view = useTruingView();
  const { state, settings, patternScale } = pieces;
  const styles = seamLineStyles(seams.display);
  const unit = pieces.unitOfMeasure === CM ? "cm" : "in";
  const parts: ReactNode[] = [];

  for (const piece of pieces.pieces) {
    const isCurrent = piece.id === state.selectedId;
    if (state.focus && !isCurrent && settings.focusOthers === "hide") continue;
    const opacity = state.focus && !isCurrent ? 0.15 : 1;
    const m = pieceMatrix(piece, patternScale);
    const g = seams.geometry.get(piece.id);
    const k = seams.sizeScale(piece);
    const items: ReactNode[] = [];
    if (g) {
      if (styles.seam && g.seam !== g.cut) {
        items.push(
          <StyledPath
            key="seam"
            d={toPathData(applyAll(m, g.seam))}
            style={styles.seam}
            stroke={stroke}
            fill={fill}
          />,
        );
      }
      // When seam and cut coincide (no allowance), draw it as the cut line.
      const cutStyle = styles.cut ?? (g.seam === g.cut ? styles.seam : null);
      if (cutStyle) {
        items.push(
          <StyledPath
            key="cut"
            d={toPathData(applyAll(m, g.cut))}
            style={cutStyle}
            stroke={stroke}
            fill={fill}
          />,
        );
      }
      if (isCurrent && seams.editing) {
        g.seamEdges.forEach((e, i) => {
          const pts = applyAll(m, e);
          const sel = seams.selectedEdges.includes(i);
          const mid = pointAtLength(pts, polylineLength(pts) / 2);
          const edge = g.edges[i];
          const label = `${i + 1}${edge.kind === "hem" ? " H" : edge.kind === "fold" ? " F" : ""} ${formatLength(g.allowances[i], unit)}`;
          items.push(
            <g key={`edge-${i}`}>
              {sel && (
                <polyline
                  points={polyline(pts)}
                  fill="none"
                  stroke={SELECT_COLOR}
                  strokeWidth={7}
                  strokeOpacity={0.6}
                />
              )}
              {seams.display.edgeLabels && (
                <text
                  x={mid.x}
                  y={mid.y}
                  fontSize={14}
                  fontFamily="sans-serif"
                  fontWeight={sel ? "bold" : "normal"}
                  textAnchor="middle"
                  fill={stroke}
                  stroke={fill}
                  strokeWidth={3}
                  paintOrder="stroke"
                >
                  {sel ? `[${label}]` : label}
                </text>
              )}
            </g>,
          );
        });
        // Corner markers while editing corners.
        if (seams.tool === "corners") {
          g.corners.forEach((ci, i) => {
            const p = apply(m, g.seam[ci]);
            items.push(
              <rect
                key={`c-${i}`}
                x={p.x - 5}
                y={p.y - 5}
                width={10}
                height={10}
                fill={fill}
                stroke={SELECT_COLOR}
                strokeWidth={2}
              />,
            );
          });
        }
      }
    }
    // Darts (legs to the apex) on the current piece while editing.
    if (isCurrent && seams.editing && piece.seam) {
      for (const d of piece.seam.darts) {
        const [la, ap, lb] = applyAll(m, [d.legA, d.apex, d.legB]);
        const bad = g?.dartIssues.includes(d.id);
        items.push(
          <g key={`dart-${d.id}`}>
            <polyline
              points={polyline([la, ap, lb])}
              fill="none"
              stroke={stroke}
              strokeWidth={1.5}
              strokeDasharray={bad ? "2 3" : undefined}
            />
            <circle
              cx={d.pressToward === "A" ? la.x : lb.x}
              cy={d.pressToward === "A" ? la.y : lb.y}
              r={4}
              fill={stroke}
            />
          </g>,
        );
      }
    }
    // Internal marks.
    for (const mark of piece.designMarks ?? []) {
      const pts = applyAll(m, mark.pts);
      if (mark.kind === "roll") {
        const bp = pts[0];
        items.push(
          <g key={mark.id}>
            <polyline
              points={polyline(pts)}
              fill="none"
              stroke={fill}
              strokeWidth={6}
            />
            <polyline
              points={polyline(pts)}
              fill="none"
              stroke={stroke}
              strokeWidth={2.5}
              strokeDasharray="20 5 2 5"
            />
            <circle
              cx={bp.x}
              cy={bp.y}
              r={7}
              fill="none"
              stroke={stroke}
              strokeWidth={2.5}
            />
            <line
              x1={bp.x - 10}
              y1={bp.y}
              x2={bp.x + 10}
              y2={bp.y}
              stroke={stroke}
              strokeWidth={2}
            />
            <line
              x1={bp.x}
              y1={bp.y - 10}
              x2={bp.x}
              y2={bp.y + 10}
              stroke={stroke}
              strokeWidth={2}
            />
            <text
              x={bp.x + 12}
              y={bp.y - 10}
              fontSize={14}
              fontFamily="sans-serif"
              fontWeight="bold"
              fill={stroke}
              stroke={fill}
              strokeWidth={3}
              paintOrder="stroke"
            >
              {t("seam.breakPoint")}
            </text>
          </g>,
        );
        if (mark.padStitch && mark.pts.length >= 2) {
          const poly = g ? g.seam : piece.outline;
          const rows = padStitchRows(
            poly,
            [mark.pts[0], mark.pts[mark.pts.length - 1]],
            (mark.spacing ?? 28.35) / k,
          );
          rows.forEach(([a, b], i) => {
            const [pa, pb] = applyAll(m, [a, b]);
            items.push(
              <line
                key={`${mark.id}-row-${i}`}
                x1={pa.x}
                y1={pa.y}
                x2={pb.x}
                y2={pb.y}
                stroke={stroke}
                strokeWidth={1.25}
                strokeDasharray="1 6"
                strokeLinecap="round"
              />,
            );
          });
        }
      } else {
        items.push(
          <g key={mark.id}>
            {mark.closed ? (
              <path
                d={toPathData(pts)}
                fill="none"
                stroke={stroke}
                strokeWidth={2}
                strokeDasharray="6 4"
              />
            ) : (
              <polyline
                points={polyline(pts)}
                fill="none"
                stroke={stroke}
                strokeWidth={3}
              />
            )}
          </g>,
        );
      }
    }
    if (items.length) {
      parts.push(
        <g key={piece.id} opacity={opacity}>
          {items}
        </g>,
      );
    }
  }

  // Truing: the second piece aligned at the seam, the curves and handles.
  if (view && seams.truing) {
    const b = pieces.pieces.find((p) => p.id === seams.truing!.bId);
    const gb = b && seams.geometry.get(b.id);
    if (b && gb) {
      parts.push(
        <g key="truing">
          <path
            d={toPathData(applyAll(view.bMatrix as Affine, gb.seam))}
            fill={SELECT_COLOR}
            fillOpacity={0.08}
            stroke={stroke}
            strokeWidth={2}
            strokeDasharray="10 5"
          />
          {[view.aCurve, view.bCurve].map((c, i) => (
            <g key={i}>
              <polyline
                points={polyline(c)}
                fill="none"
                stroke={fill}
                strokeWidth={8}
              />
              <polyline
                points={polyline(c)}
                fill="none"
                stroke={SELECT_COLOR}
                strokeWidth={3}
              />
            </g>
          ))}
          {view.handles.map((h, i) => (
            <circle
              key={i}
              cx={h.at.x}
              cy={h.at.y}
              r={5}
              fill={fill}
              stroke={SELECT_COLOR}
              strokeWidth={2}
            />
          ))}
        </g>,
      );
    }
  }

  // Draft of the dart / roll / place tools.
  if (seams.draft.length) {
    parts.push(
      <g key="seam-draft">
        <polyline
          points={polyline(seams.draft)}
          fill="none"
          stroke={SELECT_COLOR}
          strokeWidth={2}
        />
        {seams.draft.map((p, i) => (
          <circle key={i} cx={p.x} cy={p.y} r={5} fill={SELECT_COLOR} />
        ))}
      </g>,
    );
  }

  return <g data-layer="seams">{parts}</g>;
}

/** Whether the pieces layer should skip a piece's plain outline stroke. */
export function hasSeamLines(
  geometry: Map<string, unknown>,
  piece: Piece,
): boolean {
  return !!geometry.get(piece.id);
}
