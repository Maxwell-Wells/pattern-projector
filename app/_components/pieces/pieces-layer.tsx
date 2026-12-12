"use client";

/**
 * Renders the pieces inside the whole-page transform (layout px):
 * raster pieces as the source page clipped to their outline, dimension-only
 * pieces as vector outlines, plus grainlines, fold lines, labels, cut
 * hatching and the drafts of the creation tools.
 */
import { CSSProperties, ReactNode, useEffect, useMemo, useRef } from "react";
import { usePieces } from "@/_hooks/use-pieces";
import { useOptionalMarking } from "@/_hooks/use-marking";
import MarkingSymbols from "./marking-symbols";
import {
  Affine,
  applyAll,
  bounds,
  compose,
  invert,
  isMirrored,
  scaleOf,
  toCssMatrix,
  toPathData,
  translation,
} from "@/_lib/pieces/geometry";
import {
  Arrow,
  Piece,
  fitFontSize,
  foldDecoration,
  grainDecoration,
  isGeometryAltered,
  isPieceFullyCut,
  labelPlacement,
  pieceMatrix,
  viewPiece,
  visibleInView,
} from "@/_lib/pieces";
import { captureLayout, captureResolution } from "@/_lib/pieces/dom-capture";
import {
  Theme,
  fillColor,
  strokeColor,
  themeFilter,
} from "@/_lib/display-settings";
import { CSS_PIXELS_PER_INCH, PDF_TO_CSS_UNITS } from "@/_lib/pixels-per-inch";
import { labelLines, usePiecesT } from "./piece-text";
import { useOptionalSeams } from "@/_hooks/use-seams";
import SeamOverlay from "./seam-overlay";
import { Pt, derivedStatus } from "@/_lib/pieces";
import { AlterDecor, MarksDecor } from "./alter/alter-decor";
import ChalkLabel from "@/_components/projects/chalk-label";
import RecutBlock from "@/_components/projects/recut-block";

/** Raster pieces show the printed page; altered or derived ones are drawn as vectors. */
function usesRaster(piece: Piece): boolean {
  return (
    piece.source.kind === "raster" &&
    !piece.generated &&
    !isGeometryAltered(piece)
  );
}
import { useOptionalNiche } from "@/_hooks/use-niche";

const SELECT_COLOR = "#9333ea";
const MAX_PIECE_CANVAS_AREA = 4_000_000;

function arrowPath(a: Arrow): string {
  return `M${a.tip.x} ${a.tip.y}L${a.left.x} ${a.left.y}L${a.right.x} ${a.right.y}Z`;
}

/** Linear part of `m` with its scale removed. */
function unitLinear(m: Affine): Affine {
  const s = scaleOf(m) || 1;
  return [m[0] / s, m[1] / s, m[2] / s, m[3] / s, 0, 0];
}

export function RasterPiece({
  piece,
  matrix,
  style,
  trim,
}: {
  piece: Piece;
  matrix: Affine;
  style: CSSProperties;
  /** Also clip to this outline (piece-local), e.g. a cut line inside the piece. */
  trim?: Pt[] | null;
}) {
  const { sourceRef, renderVersion, patternScale } = usePieces();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const clip =
    (piece.source.kind === "raster" && piece.source.clip) || piece.outline;
  const box = useMemo(() => {
    const b = bounds(clip);
    return { x: b.x - 1, y: b.y - 1, width: b.width + 2, height: b.height + 2 };
  }, [clip]);
  const clipPath = useMemo(
    () =>
      toPathData(
        applyAll(translation(-box.x, -box.y), clip),
        (piece.holes ?? []).map((h) =>
          applyAll(translation(-box.x, -box.y), h),
        ),
      ),
    [clip, piece.holes, box],
  );
  const trimPath = useMemo(
    () =>
      trim ? toPathData(applyAll(translation(-box.x, -box.y), trim)) : null,
    [trim, box],
  );

  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(async () => {
      const container = sourceRef.current;
      const canvas = canvasRef.current;
      if (!container || !canvas) return;
      // Source position of the piece (identity placement) in layout px.
      const f = PDF_TO_CSS_UNITS * patternScale;
      const region = {
        x: box.x * f,
        y: box.y * f,
        width: box.width * f,
        height: box.height * f,
      };
      const res = captureResolution(
        region.width,
        region.height,
        Math.max(1, window.devicePixelRatio),
        MAX_PIECE_CANVAS_AREA,
      );
      const captured = await captureLayout(
        container,
        region,
        res,
        patternScale,
      );
      if (cancelled || !captured) return;
      canvas.width = captured.width;
      canvas.height = captured.height;
      canvas.getContext("2d")?.drawImage(captured, 0, 0);
      captured.width = 0;
      captured.height = 0;
    }, 150);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [sourceRef, renderVersion, patternScale, box]);

  const transform = toCssMatrix(compose(matrix, translation(box.x, box.y)));
  const canvas = (
    <canvas
      ref={canvasRef}
      style={{
        position: "absolute",
        left: 0,
        top: 0,
        width: `${box.width}px`,
        height: `${box.height}px`,
        transformOrigin: "0 0",
        transform: trimPath ? undefined : transform,
        clipPath: `path(evenodd, "${clipPath}")`,
        background: "#fff",
        ...(trimPath ? {} : style),
      }}
    />
  );
  if (!trimPath) return canvas;
  // Nested clips give the intersection of the piece and the cut line, so a
  // removed allowance isn't shown and nothing outside the piece appears.
  return (
    <div
      style={{
        position: "absolute",
        left: 0,
        top: 0,
        width: `${box.width}px`,
        height: `${box.height}px`,
        transformOrigin: "0 0",
        transform,
        clipPath: `path(evenodd, "${trimPath}")`,
        ...style,
      }}
    >
      {canvas}
    </div>
  );
}

export default function PiecesLayer({ theme }: { theme: Theme }) {
  const {
    pieces,
    state,
    settings,
    patternScale,
    global,
    draft,
    tool,
    layoutSignature,
  } = usePieces();
  const t = usePiecesT();
  const seams = useOptionalSeams();
  const marking = useOptionalMarking();
  const niche = useOptionalNiche();
  const stroke = strokeColor(theme);
  const fill = fillColor(theme);
  const ppi = CSS_PIXELS_PER_INCH;

  const globalMirrored = isMirrored(global);
  // Layout px per millimetre on the table (symbols keep their real size).
  const pxPerMm = CSS_PIXELS_PER_INCH / 25.4 / (scaleOf(global) || 1);
  let uprightLinear: Affine = [1, 0, 0, 1, 0, 0];
  try {
    uprightLinear = unitLinear(invert(global));
  } catch {}

  const recutActive = pieces.some((p) => p.recutOf);
  const items = pieces
    .map((piece) => {
      const isCurrent = piece.id === state.selectedId;
      if (state.focus && !isCurrent && settings.focusOthers === "hide")
        return null;
      // Single-piece re-cut (AFT-03): show only the re-cut copy.
      if (recutActive && !piece.recutOf) return null;
      if (niche && !niche.isVisible(piece)) return null;
      // Marking mode (MARK-01): cut pieces and the selected piece show only
      // their markings; wrong-side marking mirrors them (MARK-02).
      const marks = !!marking?.active && (isCurrent || isPieceFullyCut(piece));
      return {
        piece: marks ? viewPiece(piece, marking.wrongSideActive(piece)) : piece,
        matrix: pieceMatrix(piece, patternScale),
        isCurrent,
        marks,
      };
    })
    .filter(
      (
        x,
      ): x is {
        piece: Piece;
        matrix: Affine;
        isCurrent: boolean;
        marks: boolean;
      } => x !== null,
    );

  const opacityOf = (piece: Piece, isCurrent: boolean, marks = false) => {
    let o = 1;
    if (marks) return state.focus && !isCurrent ? 0.15 : 1;
    if (state.focus && !isCurrent) o *= 0.15;
    if (isPieceFullyCut(piece)) o *= settings.cutStyle === "ghost" ? 0.3 : 0.6;
    return o;
  };

  const svgParts: ReactNode[] = [];
  for (const { piece, matrix, isCurrent, marks } of items) {
    const outline = applyAll(matrix, piece.outline);
    const holes = (piece.holes ?? []).map((h) => applyAll(matrix, h));
    const d = toPathData(outline, holes);
    const opacity = opacityOf(piece, isCurrent, marks);
    const cut = isPieceFullyCut(piece) && !marks;
    const grain = grainDecoration(
      piece,
      matrix,
      settings.grainExtension * ppi,
      0.35 * ppi,
    );
    const fold = foldDecoration(piece, matrix, 0.9 * ppi);
    const label = labelPlacement(piece, matrix);
    const pieceMirrored = isMirrored(compose(global, matrix));
    const warnings: string[] = [];
    if (!piece.grainline) warnings.push(t("noGrainline"));
    if (piece.reviewFlags && piece.reviewFlags.length > 0) {
      warnings.push(t("alter.needsReview"));
    }
    if (piece.generated?.kind === "proportional") {
      warnings.push(t("alter.approxWarning"));
    }
    if (
      piece.source.kind === "raster" &&
      piece.source.layoutSignature !== layoutSignature
    ) {
      warnings.push(t("layoutChanged"));
    }
    if (piece.derived) {
      const st = derivedStatus(piece, pieces, patternScale);
      if (st !== "ok") warnings.push(t(`seam.derivedStatus.${st}`));
    }
    const lines =
      settings.showLabels && !marks
        ? [...labelLines(t, piece, pieceMirrored)]
        : [];
    const allLines = [...lines, ...warnings.map((w) => `⚠ ${w}`)];
    const fontSize = fitFontSize(
      allLines,
      (settings.labelSize * ppi) / 0.72,
      label.radius,
    );
    const textLinear =
      settings.labelOrientation === "piece"
        ? unitLinear(matrix)
        : uprightLinear;
    const lt: Affine = [
      ...textLinear.slice(0, 4),
      label.point.x,
      label.point.y,
    ] as Affine;

    svgParts.push(
      <g key={piece.id} opacity={opacity}>
        {cut && settings.cutStyle === "hatch" && (
          <path d={d} fill="url(#pieces-hatch)" fillRule="evenodd" />
        )}
        {marks && (
          <path
            d={d}
            fill="none"
            fillRule="evenodd"
            stroke={stroke}
            strokeWidth={2}
            opacity={0.35}
          />
        )}
        {marks && marking && (
          <MarkingSymbols
            piece={piece}
            matrix={matrix}
            uprightLinear={uprightLinear}
            stroke={stroke}
            fill={fill}
            settings={marking.settings}
            pxPerMm={pxPerMm}
            currentId={isCurrent ? marking.current?.id ?? null : null}
            visible={(m) => visibleInView(m, marking.view)}
            highlightColor={SELECT_COLOR}
          />
        )}
        {!usesRaster(piece) && !seams?.geometry.get(piece.id) && !marks && (
          <path
            d={d}
            fill="none"
            fillRule="evenodd"
            stroke={stroke}
            strokeWidth={2}
          />
        )}
        <MarksDecor piece={piece} matrix={matrix} stroke={stroke} fill={fill} />
        {isCurrent && <AlterDecor piece={piece} matrix={matrix} />}
        {isCurrent && (
          <path
            d={d}
            fill="none"
            stroke={SELECT_COLOR}
            strokeWidth={3}
            strokeDasharray="10 6"
          />
        )}
        {fold && (
          <g>
            <line
              x1={fold.line[0].x}
              y1={fold.line[0].y}
              x2={fold.line[1].x}
              y2={fold.line[1].y}
              stroke={fill}
              strokeWidth={8}
            />
            <line
              x1={fold.line[0].x}
              y1={fold.line[0].y}
              x2={fold.line[1].x}
              y2={fold.line[1].y}
              stroke={stroke}
              strokeWidth={4}
              strokeDasharray="24 6 4 6"
            />
            {fold.brackets.map((b, i) => (
              <g key={i}>
                <line
                  x1={b.from.x}
                  y1={b.from.y}
                  x2={b.to.x}
                  y2={b.to.y}
                  stroke={stroke}
                  strokeWidth={3}
                />
                <path d={arrowPath(b.arrow)} fill={stroke} />
              </g>
            ))}
          </g>
        )}
        {grain && (
          // DISP-06 / D#7: the grainline is always drawn; it is never toggleable.
          <g>
            <line
              x1={grain.line[0].x}
              y1={grain.line[0].y}
              x2={grain.line[1].x}
              y2={grain.line[1].y}
              stroke={fill}
              strokeWidth={9}
              strokeLinecap="round"
            />
            <line
              x1={grain.line[0].x}
              y1={grain.line[0].y}
              x2={grain.line[1].x}
              y2={grain.line[1].y}
              stroke={stroke}
              strokeWidth={4}
            />
            <line
              x1={grain.original[0].x}
              y1={grain.original[0].y}
              x2={grain.original[1].x}
              y2={grain.original[1].y}
              stroke={stroke}
              strokeWidth={8}
            />
            {grain.arrows.map((a, i) => (
              <path
                key={i}
                d={arrowPath(a)}
                fill={stroke}
                stroke={fill}
                strokeWidth={2}
              />
            ))}
          </g>
        )}
        <ChalkLabel
          piece={piece}
          global={global}
          patternScale={patternScale}
          stroke={stroke}
          fill={fill}
        />
        {allLines.length > 0 && (
          <g transform={`matrix(${lt.join(",")})`}>
            <text
              textAnchor="middle"
              fontFamily="sans-serif"
              fontWeight="bold"
              fontSize={fontSize}
              fill={stroke}
              stroke={fill}
              strokeWidth={fontSize * 0.12}
              paintOrder="stroke"
              y={
                (-(allLines.length - 1) * 1.2 * fontSize) / 2 + fontSize * 0.35
              }
            >
              {allLines.map((l, i) => (
                <tspan key={i} x={0} dy={i === 0 ? 0 : 1.2 * fontSize}>
                  {l}
                </tspan>
              ))}
            </text>
          </g>
        )}
      </g>,
    );
  }

  // Drafts of the creation tools (layout px).
  if (draft.length > 0) {
    const pts = draft.map((p) => `${p.x},${p.y}`).join(" ");
    svgParts.push(
      <g key="draft">
        <polyline
          points={pts}
          fill={tool === "polygon" ? "rgba(147,51,234,0.15)" : "none"}
          stroke={SELECT_COLOR}
          strokeWidth={3}
          strokeDasharray={tool === "polygon" ? "8 4" : undefined}
        />
        {draft.map((p, i) => (
          <circle
            key={i}
            cx={p.x}
            cy={p.y}
            r={i === 0 ? 8 : 5}
            fill={SELECT_COLOR}
          />
        ))}
      </g>,
    );
  }

  // Points of the marking being added.
  const selectedItem = items.find((x) => x.isCurrent);
  if (marking && marking.draft.length > 0 && selectedItem) {
    const flipped = marking.wrongSideActive(
      state.doc.pieces.find((p) => p.id === selectedItem.piece.id) ??
        selectedItem.piece,
    );
    const ax = selectedItem.piece.anchor.x;
    const pts = marking.draft.map(
      (q) =>
        applyAll(selectedItem.matrix, [
          flipped ? { x: 2 * ax - q.x, y: q.y } : q,
        ])[0],
    );
    svgParts.push(
      <g key="mark-draft">
        <polyline
          points={pts.map((q) => `${q.x},${q.y}`).join(" ")}
          fill="none"
          stroke={SELECT_COLOR}
          strokeWidth={3}
          strokeDasharray="8 4"
        />
        {pts.map((q, i) => (
          <circle key={i} cx={q.x} cy={q.y} r={6} fill={SELECT_COLOR} />
        ))}
      </g>,
    );
  }

  return (
    <div
      className="absolute left-0 top-0 pointer-events-none"
      style={{ width: 0, height: 0 }}
    >
      {items
        .filter(({ piece, marks }) => usesRaster(piece) && !marks)
        .map(({ piece, matrix, isCurrent }) => (
          <RasterPiece
            key={piece.id}
            piece={piece}
            matrix={matrix}
            style={{
              filter: themeFilter(theme),
              opacity: opacityOf(piece, isCurrent),
            }}
            trim={
              seams?.display.trimRaster
                ? seams.geometry.get(piece.id)?.cut ?? null
                : null
            }
          />
        ))}
      <svg
        className="absolute left-0 top-0"
        width={1}
        height={1}
        style={{ overflow: "visible" }}
        data-mirrored={globalMirrored}
      >
        <defs>
          <pattern
            id="pieces-hatch"
            patternUnits="userSpaceOnUse"
            width={16}
            height={16}
            patternTransform="rotate(45)"
          >
            <line
              x1={0}
              y1={0}
              x2={0}
              y2={16}
              stroke={stroke}
              strokeWidth={3}
            />
          </pattern>
        </defs>
        {seams && <SeamOverlay stroke={stroke} fill={fill} />}
        <RecutBlock stroke={stroke} />
        {svgParts}
      </svg>
    </div>
  );
}
