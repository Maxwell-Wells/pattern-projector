"use client";

import { Affine } from "@/_lib/pieces/geometry";
import { Piece } from "@/_lib/pieces";
import { chalkLabel, chalkPlacement, chalkText } from "@/_lib/projects/chalk";
import {
  rotation as rot,
  compose,
  invert,
  scaleOf,
} from "@/_lib/pieces/geometry";
import { useOptionalProject } from "@/_hooks/use-project";
import { usePieces } from "@/_hooks/use-pieces";
import { mmToPx } from "@/_lib/projects/recut";

/** TRK-03: short label text inside the cut line, sized for chalk or pen. */
export default function ChalkLabel({
  piece,
  global,
  patternScale,
  stroke,
  fill,
}: {
  piece: Piece;
  global: Affine;
  patternScale: number;
  stroke: string;
  fill: string;
}) {
  const project = useOptionalProject();
  const pieces = usePieces();
  if (!project || !project.chalk.enabled) return null;
  const spec = project.project?.pieceLabels[piece.id];
  const baseText = chalkText(
    piece,
    project.chalk,
    pieces.state.activeMaterial,
    spec?.text,
  );
  // The layer is in layout px; the text is sized in table px (mm on the mat).
  const g = scaleOf(global) || 1;
  const fontTable = mmToPx(project.chalk.sizeMm) / 0.72;
  const pl = chalkPlacement(
    piece,
    patternScale,
    global,
    spec?.edge ?? 0,
    fontTable,
    baseText.length + 2,
  );
  if (!pl) return null;
  const text = chalkLabel(
    piece,
    project.chalk,
    pieces.state.activeMaterial,
    spec?.text,
    pl.grainRelative,
  );
  // Upright on the table: undo the page's rotation/mirroring, then turn to
  // the edge direction.
  const inv = invert(global);
  const si = scaleOf(inv) || 1;
  const lin: Affine = [
    inv[0] / si,
    inv[1] / si,
    inv[2] / si,
    inv[3] / si,
    0,
    0,
  ];
  const m = compose(lin, rot(pl.tableAngle));
  const size = pl.fontPx / g;
  const matrix: Affine = [m[0], m[1], m[2], m[3], pl.point.x, pl.point.y];
  return (
    <g transform={`matrix(${matrix.join(",")})`} data-chalk-label={piece.id}>
      <text
        textAnchor="middle"
        dominantBaseline="central"
        fontFamily="sans-serif"
        fontWeight="bold"
        fontSize={size}
        fill={stroke}
        stroke={fill}
        strokeWidth={size * 0.12}
        paintOrder="stroke"
      >
        {text}
      </text>
    </g>
  );
}
