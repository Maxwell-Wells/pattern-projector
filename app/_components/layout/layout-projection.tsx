"use client";

/**
 * Projects the active material's layout on the table at true scale (layout
 * px = fabric pt · 96/72, inside the whole-page transform), one table-sized
 * section at a time. Pieces can be slid live over the real fabric (LAY-06),
 * flaws can be marked by tapping (FAB-02). Sections only change on a press.
 */
import { ReactNode, useMemo, useRef } from "react";
import Matrix, { inverse } from "ml-matrix";
import { useLayout } from "@/_hooks/use-layout";
import { usePieces } from "@/_hooks/use-pieces";
import { useTransformContext } from "@/_hooks/use-transform-context";
import { useKeyDown } from "@/_hooks/use-key-down";
import { KeyCode } from "@/_lib/key-code";
import { transformPoint } from "@/_lib/geometry";
import {
  Affine,
  applyAll,
  compose,
  pointInPolygon,
  scaling,
  toPathData,
  translation,
} from "@/_lib/pieces/geometry";
import {
  PT_TO_PX,
  Pt,
  grainDecoration,
  labelPlacement,
  fitFontSize,
} from "@/_lib/pieces";
import {
  InstanceGeometry,
  borderLineY,
  canvasWidth,
  geometryOf,
  hasRepeat,
  repeatGridLines,
  sectionAt,
  sectionRelation,
  shrinkFactors,
} from "@/_lib/layout";
import {
  Theme,
  fillColor,
  strokeColor,
  themeFilter,
} from "@/_lib/display-settings";
import { CSS_PIXELS_PER_INCH } from "@/_lib/pixels-per-inch";
import { RasterPiece } from "@/_components/pieces/pieces-layer";
import { pieceTitle, usePiecesT } from "@/_components/pieces/piece-text";
import { fmtLen, lenUnit, materialLabel, useLayoutT } from "./layout-text";

function arrowPath(a: { tip: Pt; left: Pt; right: Pt }): string {
  return `M${a.tip.x} ${a.tip.y}L${a.left.x} ${a.left.y}L${a.right.x} ${a.right.y}Z`;
}

/** Current section geometry and placed instance geometries. */
function useProjectionModel() {
  const L = useLayout();
  const section = sectionAt(
    L.section,
    L.tableLength,
    L.doc.settings.sectionOverlap,
  );
  // fabric pt → layout px for this section
  const base: Affine = compose(
    scaling(PT_TO_PX),
    translation(-section.start, 0),
  );
  const geoms = useMemo(() => {
    const out: { id: string; pieceId: string; g: InstanceGeometry }[] = [];
    if (!L.layout || !L.ctx) return out;
    for (const i of L.layout.instances) {
      if (!i.placed) continue;
      const g = geometryOf(L.ctx, i);
      if (g) out.push({ id: i.id, pieceId: i.pieceId, g });
    }
    return out;
  }, [L.layout, L.ctx]);
  return { L, section, base, geoms };
}

export function LayoutInteraction({
  calibrationTransform,
  children,
}: {
  calibrationTransform: Matrix;
  children: ReactNode;
}) {
  const { L, section, geoms } = useProjectionModel();
  const transform = useTransformContext();
  const drag = useRef<{ id: string; start: Pt; x: number; y: number } | null>(
    null,
  );
  const active = L.projecting && !!L.fabric;

  useKeyDown(() => active && L.setSection(L.section - 1), [KeyCode.Comma]);
  useKeyDown(() => active && L.setSection(L.section + 1), [KeyCode.Period]);

  function toFabric(e: React.PointerEvent): Pt {
    const p = transformPoint(
      { x: e.clientX, y: e.clientY },
      inverse(calibrationTransform.mmul(transform)),
    );
    return { x: p.x / PT_TO_PX + section.start, y: p.y / PT_TO_PX };
  }

  function onDown(e: React.PointerEvent) {
    if (!active || e.button > 0) return;
    const p = toFabric(e);
    if (L.tool === "flaw") {
      e.stopPropagation();
      e.preventDefault();
      L.addFlaw({
        x: p.x,
        y: p.y,
        radius: 72 / 2.54,
        severity: "avoid",
        note: "",
      });
      return;
    }
    for (let k = geoms.length - 1; k >= 0; k--) {
      const { id, g } = geoms[k];
      if (!g.shape.polys.some((poly) => pointInPolygon(p, poly))) continue;
      const inst = L.layout?.instances.find((i) => i.id === id);
      e.stopPropagation();
      L.selectInstance(id);
      if (inst && !inst.locked && L.layout) {
        L.setInstances(L.layout.instances); // undo point
        drag.current = { id, start: p, x: inst.x, y: inst.y };
        (e.target as Element).setPointerCapture?.(e.pointerId);
      }
      return;
    }
  }

  function onMove(e: React.PointerEvent) {
    const d = drag.current;
    if (!d) return;
    e.stopPropagation();
    if (e.buttons === 0 && e.pointerType === "mouse") {
      drag.current = null;
      return;
    }
    const p = toFabric(e);
    L.moveInstance(d.id, d.x + p.x - d.start.x, d.y + p.y - d.start.y);
  }

  function onUp(e: React.PointerEvent) {
    const d = drag.current;
    if (!d) return;
    e.stopPropagation();
    drag.current = null;
    L.finishDrag(d.id);
  }

  return (
    <div
      onPointerDownCapture={onDown}
      onPointerMoveCapture={onMove}
      onPointerUpCapture={onUp}
      className={active && L.tool === "flaw" ? "cursor-crosshair" : ""}
    >
      {children}
    </div>
  );
}

export default function LayoutProjection({ theme }: { theme: Theme }) {
  const { L, section, base, geoms } = useProjectionModel();
  const pieces = usePieces();
  const t = useLayoutT();
  const pt = usePiecesT();
  const stroke = strokeColor(theme);
  const fill = fillColor(theme);
  const fabric = L.fabric;
  if (!fabric || !L.layout) return null;
  const ppi = CSS_PIXELS_PER_INCH;
  const u = lenUnit(L.unitOfMeasure);
  const W = canvasWidth(fabric);
  const secLen = section.end - section.start;
  const x0 = 0;
  const x1 = secLen * PT_TO_PX;
  const y = (v: number) => v * PT_TO_PX;
  const shrink = shrinkFactors(fabric);
  const shrinkOn = shrink.length !== 1 || shrink.width !== 1;
  const visible = geoms.filter(
    ({ g }) => sectionRelation(g.shape.box, section) !== "outside",
  );
  const step =
    section.start -
    (L.section > 0
      ? sectionAt(L.section - 1, L.tableLength, L.doc.settings.sectionOverlap)
          .start
      : 0);
  const header = [
    materialLabel(pt, L.activeKey ?? ""),
    fabric.name,
    t("proj.section", { n: L.section + 1, total: L.sections }),
  ]
    .filter(Boolean)
    .join(" · ");
  const font = 0.28 * ppi;
  const grid =
    L.doc.settings.showRepeat && hasRepeat(fabric)
      ? repeatGridLines(fabric, section.end, W).filter(
          (l) => Math.max(l.a.x, l.b.x) >= section.start,
        )
      : [];
  const borderY = borderLineY(fabric);

  return (
    <div
      className="absolute left-0 top-0 pointer-events-none"
      style={{ width: 0, height: 0 }}
    >
      {visible.map(({ id, pieceId, g }) => {
        const piece = L.pieceById.get(pieceId);
        if (!piece || piece.source.kind !== "raster") return null;
        return g.matrices.map((m, k) => (
          <RasterPiece
            key={`${id}-${k}`}
            piece={piece}
            matrix={compose(base, m)}
            style={{ filter: themeFilter(theme) }}
          />
        ));
      })}
      <svg
        className="absolute left-0 top-0"
        width={1}
        height={1}
        style={{ overflow: "visible" }}
      >
        {/* Fabric edges of this section */}
        <g stroke={stroke} strokeWidth={3}>
          <line
            x1={x0}
            y1={0}
            x2={x1}
            y2={0}
            strokeDasharray={
              fabric.fold === "lengthwise" ? "24 6 4 6" : undefined
            }
          />
          <line x1={x0} y1={y(W)} x2={x1} y2={y(W)} />
          <line x1={x0} y1={0} x2={x0} y2={y(W)} strokeDasharray="6 10" />
          <line x1={x1} y1={0} x2={x1} y2={y(W)} strokeDasharray="6 10" />
        </g>
        {L.section > 0 && (
          <line
            x1={y(L.doc.settings.sectionOverlap)}
            y1={0}
            x2={y(L.doc.settings.sectionOverlap)}
            y2={y(W)}
            stroke={stroke}
            strokeWidth={1}
            strokeDasharray="2 8"
          />
        )}
        {borderY !== null && (
          <line
            x1={x0}
            y1={y(borderY)}
            x2={x1}
            y2={y(borderY)}
            stroke={stroke}
            strokeWidth={2}
            strokeDasharray="12 4"
          />
        )}
        {grid.map((l, i) => {
          const a = { x: (l.a.x - section.start) * PT_TO_PX, y: y(l.a.y) };
          const b = { x: (l.b.x - section.start) * PT_TO_PX, y: y(l.b.y) };
          return (
            <line
              key={i}
              x1={a.x}
              y1={a.y}
              x2={b.x}
              y2={b.y}
              stroke={stroke}
              strokeOpacity={0.35}
              strokeWidth={1}
              strokeDasharray="4 6"
            />
          );
        })}
        {/* Header and always-visible scale notes (D#1) */}
        <text
          x={x0 + 4}
          y={-font * 0.6}
          fontSize={font}
          fill={stroke}
          fontFamily="sans-serif"
          fontWeight="bold"
        >
          {header}
          {L.section > 0
            ? ` · ${t("proj.advance", { length: fmtLen(step, u) })}`
            : ""}
        </text>
        {shrinkOn && (
          <text
            x={x0 + 4}
            y={-font * 1.9}
            fontSize={font}
            fill={stroke}
            fontFamily="sans-serif"
            fontWeight="bold"
          >
            {t("shrinkActive", {
              length: fabric.shrinkLength,
              width: fabric.shrinkWidth,
            })}
          </text>
        )}
        {fabric.nap === "oneWay" && (
          <text
            x={x1 - 4}
            y={-font * 0.6}
            fontSize={font}
            textAnchor="end"
            fill={stroke}
            fontFamily="sans-serif"
          >
            {fabric.napDirection === 1 ? t("napRight") : t("napLeft")}
          </text>
        )}
        {visible.map(({ id, pieceId, g }) => {
          const piece = L.pieceById.get(pieceId);
          const inst = L.layout?.instances.find((i) => i.id === id);
          if (!piece || !inst) return null;
          const ms = g.matrices.map((m) => compose(base, m));
          const rel = sectionRelation(g.shape.box, section);
          const selected = L.selectedInstance === id;
          const grain = grainDecoration(
            piece,
            ms[0],
            pieces.settings.grainExtension * ppi,
            0.35 * ppi,
          );
          const label = labelPlacement(piece, ms[0]);
          const cut = piece.cuts.find((c) => c.id === inst.cutId);
          const lines = [pieceTitle(pt, piece).toLocaleUpperCase()];
          if (inst.size) lines.push(inst.size);
          if (
            fabric.fold === "single" &&
            cut?.mirrorRule === "pair" &&
            !piece.onFold
          ) {
            lines.push(inst.mirrored ? t("proj.right") : t("proj.left"));
          } else if (fabric.fold === "lengthwise" && !piece.onFold) {
            lines.push(t("proj.pair"));
          }
          if (piece.onFold && fabric.fold === "lengthwise")
            lines.push(t("proj.onFold"));
          if (rel === "continuesAfter" || rel === "both")
            lines.push(t("proj.continues"));
          if (rel === "startsBefore") lines.push(t("proj.continued"));
          const fs = fitFontSize(
            lines,
            (pieces.settings.labelSize * ppi) / 0.72,
            label.radius,
          );
          return (
            <g key={id}>
              {ms.map((m, k) => (
                <path
                  key={k}
                  d={toPathData(
                    applyAll(m, piece.outline),
                    (piece.holes ?? []).map((h) => applyAll(m, h)),
                  )}
                  fill="none"
                  fillRule="evenodd"
                  stroke={selected ? "#9333ea" : stroke}
                  strokeWidth={
                    selected ? 4 : piece.source.kind === "shape" ? 2 : 0
                  }
                  strokeDasharray={selected ? "10 6" : undefined}
                />
              ))}
              {g.matrices.length > 1 && g.fold && (
                <line
                  x1={(g.fold[0].x - section.start) * PT_TO_PX}
                  y1={y(g.fold[0].y)}
                  x2={(g.fold[1].x - section.start) * PT_TO_PX}
                  y2={y(g.fold[1].y)}
                  stroke={stroke}
                  strokeWidth={2}
                  strokeDasharray="24 6 4 6"
                />
              )}
              {grain && (
                // D#7: the grainline is always drawn.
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
              <text
                x={label.point.x}
                y={
                  label.point.y -
                  ((lines.length - 1) * 1.2 * fs) / 2 +
                  fs * 0.35
                }
                textAnchor="middle"
                fontFamily="sans-serif"
                fontWeight="bold"
                fontSize={fs}
                fill={stroke}
                stroke={fill}
                strokeWidth={fs * 0.12}
                paintOrder="stroke"
              >
                {lines.map((l, i) => (
                  <tspan key={i} x={label.point.x} dy={i === 0 ? 0 : 1.2 * fs}>
                    {l}
                  </tspan>
                ))}
              </text>
            </g>
          );
        })}
        {fabric.flaws.map((f) => {
          const cx = (f.x - section.start) * PT_TO_PX;
          const cy = y(f.y);
          const r = y(f.radius);
          if (cx + r < x0 || cx - r > x1) return null;
          return (
            <g key={f.id} stroke={stroke} strokeWidth={3} fill="none">
              <circle cx={cx} cy={cy} r={r} />
              <line x1={cx - r} y1={cy - r} x2={cx + r} y2={cy + r} />
              <line x1={cx - r} y1={cy + r} x2={cx + r} y2={cy - r} />
              {f.severity === "hiddenOk" && (
                <text
                  x={cx + r + 4}
                  y={cy}
                  fontSize={font * 0.7}
                  fill={stroke}
                  stroke="none"
                >
                  {t("flaws.hiddenOkShort")}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}
