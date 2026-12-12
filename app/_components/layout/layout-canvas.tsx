"use client";

/**
 * The virtual fabric (LAY-01): an SVG of the active material's fabric in
 * fabric pt, with placed pieces, overlaps, flaws, the repeat grid, the fold,
 * the border feature, the diagram underlay (LAY-10) and leftovers (NICHE-06).
 * Pieces are dragged with the pointer; nothing moves on its own.
 */
import { PointerEvent, useMemo, useRef } from "react";
import { useLayout } from "@/_hooks/use-layout";
import {
  Affine,
  apply,
  applyAll,
  invert,
  pointInPolygon,
  toPathData,
} from "@/_lib/pieces/geometry";
import {
  LeftoverRegion,
  borderLineY,
  canvasWidth,
  geometryOf,
  hasRepeat,
  repeatGridLines,
  shrinkageActive,
} from "@/_lib/layout";
import { Pt } from "@/_lib/pieces";
import { LayoutT, fmtLen, lenUnit } from "./layout-text";

export type CanvasMode = "select" | "flaw" | "matchPoint";

function hue(id: string): number {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) % 360;
  return h;
}

export default function LayoutCanvas({
  t,
  zoom,
  mode,
  onMatchPoint,
  leftovers,
  onSelectLeftover,
}: {
  t: LayoutT;
  /** Screen px per pt. */
  zoom: number;
  mode: CanvasMode;
  onMatchPoint: (pieceId: string, local: Pt) => void;
  leftovers: LeftoverRegion[] | null;
  onSelectLeftover?: (i: number) => void;
}) {
  const L = useLayout();
  const { layout, fabric, ctx, stats, issues, doc } = L;
  const svgRef = useRef<SVGSVGElement>(null);
  const drag = useRef<{ id: string; start: Pt; x: number; y: number } | null>(
    null,
  );
  const u = lenUnit(L.unitOfMeasure);

  const geoms = useMemo(() => {
    const m = new Map<string, ReturnType<typeof geometryOf>>();
    if (!layout || !ctx) return m;
    for (const i of layout.instances)
      if (i.placed) m.set(i.id, geometryOf(ctx, i));
    return m;
  }, [layout, ctx]);

  const errorIds = useMemo(() => {
    const s = new Set<string>();
    for (const i of issues) {
      if (i.accepted || i.severity !== "error") continue;
      for (const id of i.instanceIds) s.add(id);
    }
    return s;
  }, [issues]);

  if (!layout || !fabric || !ctx) return null;

  const W = canvasWidth(fabric);
  const used = stats?.usedLength ?? 0;
  const len = Math.max(
    fabric.length > 0 ? fabric.length : 0,
    used + (30 * 72) / 2.54,
    L.diagram?.length ?? 0,
    W,
  );
  const pad = 40 / zoom;
  const vb = { x: -pad, y: -pad * 1.5, w: len + 2 * pad, h: W + pad * 3 };
  const stroke = 1.5 / zoom;
  const fontSize = 13 / zoom;

  function toFabric(e: PointerEvent): Pt {
    const svg = svgRef.current;
    if (!svg) return { x: 0, y: 0 };
    const m = svg.getScreenCTM();
    if (!m) return { x: 0, y: 0 };
    const inv = m.inverse();
    return {
      x: inv.a * e.clientX + inv.c * e.clientY + inv.e,
      y: inv.b * e.clientX + inv.d * e.clientY + inv.f,
    };
  }

  function hit(p: Pt): string | null {
    if (!layout) return null;
    for (let k = layout.instances.length - 1; k >= 0; k--) {
      const inst = layout.instances[k];
      const g = geoms.get(inst.id);
      if (!g) continue;
      if (g.shape.polys.some((poly) => pointInPolygon(p, poly))) return inst.id;
    }
    return null;
  }

  function onDown(e: PointerEvent<SVGSVGElement>) {
    if (e.button > 0 || !layout) return;
    const p = toFabric(e);
    if (mode === "flaw") {
      L.addFlaw({
        x: p.x,
        y: p.y,
        radius: (1 * 72) / 2.54,
        severity: "avoid",
        note: "",
      });
      return;
    }
    const id = hit(p);
    if (mode === "matchPoint") {
      const inst = layout.instances.find((i) => i.id === id);
      const g = id ? geoms.get(id) : null;
      if (inst && g) {
        try {
          onMatchPoint(inst.pieceId, apply(invert(g.matrices[0]), p));
        } catch {}
      }
      return;
    }
    L.selectInstance(id);
    if (id) {
      const inst = layout.instances.find((i) => i.id === id);
      if (inst && !inst.locked) {
        L.setInstances(layout.instances); // undo point
        drag.current = { id, start: p, x: inst.x, y: inst.y };
        (e.target as Element).setPointerCapture?.(e.pointerId);
      }
    }
  }

  function onMove(e: PointerEvent<SVGSVGElement>) {
    const d = drag.current;
    if (!d) return;
    const p = toFabric(e);
    L.moveInstance(d.id, d.x + p.x - d.start.x, d.y + p.y - d.start.y);
  }

  function onUp() {
    const d = drag.current;
    drag.current = null;
    if (d) L.finishDrag(d.id);
  }

  const grid =
    doc.settings.showRepeat && hasRepeat(fabric)
      ? repeatGridLines(fabric, len, W)
      : [];
  const borderY = borderLineY(fabric);

  return (
    <svg
      ref={svgRef}
      width={vb.w * zoom}
      height={vb.h * zoom}
      viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`}
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      className={`select-none touch-none ${mode !== "select" ? "cursor-crosshair" : ""}`}
      role="img"
      aria-label={t("canvasLabel")}
    >
      <defs>
        <pattern
          id="lay-off"
          patternUnits="userSpaceOnUse"
          width={12 / zoom}
          height={12 / zoom}
          patternTransform="rotate(45)"
        >
          <line
            x1={0}
            y1={0}
            x2={0}
            y2={12 / zoom}
            stroke="#9ca3af"
            strokeWidth={stroke}
          />
        </pattern>
      </defs>
      {/* Fabric */}
      <rect
        x={0}
        y={0}
        width={fabric.length > 0 ? fabric.length : len}
        height={W}
        fill="#fef9c3"
        className="dark:opacity-30"
        stroke="#a16207"
        strokeWidth={stroke}
      />
      {fabric.length > 0 && fabric.length < len && (
        <rect
          x={fabric.length}
          y={0}
          width={len - fabric.length}
          height={W}
          fill="url(#lay-off)"
        />
      )}
      {L.diagram && (
        <image
          href={L.diagram.dataUrl}
          x={0}
          y={0}
          width={L.diagram.length}
          height={W}
          preserveAspectRatio="none"
          opacity={L.diagram.opacity}
        />
      )}
      {grid.map((g, i) => (
        <line
          key={i}
          x1={g.a.x}
          y1={g.a.y}
          x2={g.b.x}
          y2={g.b.y}
          stroke="#0ea5e9"
          strokeWidth={stroke * 0.7}
          strokeDasharray={`${4 / zoom} ${4 / zoom}`}
        />
      ))}
      {/* Edges */}
      <text x={0} y={-6 / zoom} fontSize={fontSize} fill="currentColor">
        {fabric.fold === "lengthwise" ? t("edge.fold") : t("edge.selvage")}
      </text>
      <text x={0} y={W + 16 / zoom} fontSize={fontSize} fill="currentColor">
        {t("edge.selvage")} · {fmtLen(fabric.width, u)}
        {fabric.fold === "lengthwise" ? ` (${t("folded")})` : ""}
      </text>
      {fabric.fold === "lengthwise" && (
        <line
          x1={0}
          y1={0}
          x2={len}
          y2={0}
          stroke="#a16207"
          strokeWidth={stroke * 2.5}
          strokeDasharray={`${16 / zoom} ${4 / zoom} ${3 / zoom} ${4 / zoom}`}
        />
      )}
      {borderY !== null && (
        <line
          x1={0}
          y1={borderY}
          x2={len}
          y2={borderY}
          stroke="#db2777"
          strokeWidth={stroke * 2}
        />
      )}
      {fabric.nap === "oneWay" && (
        <text
          x={len / 2}
          y={-6 / zoom}
          fontSize={fontSize}
          fill="currentColor"
          textAnchor="middle"
        >
          {fabric.napDirection === 1 ? t("napRight") : t("napLeft")}
        </text>
      )}
      {/* Leftovers (NICHE-06) */}
      {leftovers?.map((r, i) => (
        <g
          key={`lo${i}`}
          onPointerDown={(e) => {
            if (onSelectLeftover) {
              e.stopPropagation();
              onSelectLeftover(i);
            }
          }}
        >
          <path
            d={toPathData(r.outline)}
            fill="rgba(34,197,94,0.25)"
            stroke="#16a34a"
            strokeWidth={stroke}
          />
          <rect
            x={r.rect.x}
            y={r.rect.y}
            width={r.rect.width}
            height={r.rect.height}
            fill="none"
            stroke="#15803d"
            strokeWidth={stroke}
            strokeDasharray={`${6 / zoom} ${3 / zoom}`}
          />
        </g>
      ))}
      {/* Pieces */}
      {layout.instances.map((inst) => {
        const g = geoms.get(inst.id);
        const piece = L.pieceById.get(inst.pieceId);
        if (!g || !piece) return null;
        const selected = L.selectedInstance === inst.id;
        const err = errorIds.has(inst.id);
        const h = hue(piece.id);
        const halves = g.matrices.map((m: Affine, k: number) => (
          <path
            key={k}
            d={toPathData(
              applyAll(m, piece.outline),
              (piece.holes ?? []).map((ho) => applyAll(m, ho)),
            )}
            fillRule="evenodd"
            fill={`hsla(${h},70%,60%,0.45)`}
            stroke={
              err ? "#dc2626" : selected ? "#9333ea" : `hsl(${h},60%,30%)`
            }
            strokeWidth={stroke * (selected || err ? 2.5 : 1)}
            strokeDasharray={err ? `${5 / zoom} ${3 / zoom}` : undefined}
          />
        ));
        const m = g.matrices[0];
        const c = {
          x: g.shape.box.x + g.shape.box.width / 2,
          y: g.shape.box.y + g.shape.box.height / 2,
        };
        const gl = piece.grainline ? applyAll(m, piece.grainline) : null;
        const cut = piece.cuts.find((x) => x.id === inst.cutId);
        const pair =
          fabric.fold === "single" &&
          !piece.onFold &&
          cut?.mirrorRule === "pair";
        const lr = pair
          ? inst.mirrored
            ? t("right")
            : t("left")
          : inst.mirrored
            ? "↔"
            : "";
        return (
          <g key={inst.id}>
            {halves}
            {g.matrices.length > 1 && g.fold && (
              <line
                x1={g.fold[0].x}
                y1={g.fold[0].y}
                x2={g.fold[1].x}
                y2={g.fold[1].y}
                stroke="currentColor"
                strokeWidth={stroke}
                strokeDasharray={`${8 / zoom} ${3 / zoom} ${2 / zoom} ${3 / zoom}`}
              />
            )}
            {gl && (
              <g stroke="currentColor" strokeWidth={stroke * 1.5}>
                <line x1={gl[0].x} y1={gl[0].y} x2={gl[1].x} y2={gl[1].y} />
                <circle
                  cx={gl[1].x}
                  cy={gl[1].y}
                  r={3 / zoom}
                  fill="currentColor"
                />
              </g>
            )}
            {L.optionsOf(piece.id).matchPoints.map((mp) => {
              const q = apply(m, mp);
              const s = 5 / zoom;
              return (
                <path
                  key={mp.id}
                  d={`M${q.x} ${q.y - s}L${q.x + s} ${q.y}L${q.x} ${q.y + s}L${q.x - s} ${q.y}Z`}
                  fill="#0ea5e9"
                  stroke="#0c4a6e"
                  strokeWidth={stroke * 0.6}
                />
              );
            })}
            <text
              x={c.x}
              y={c.y}
              fontSize={fontSize}
              textAnchor="middle"
              fill="currentColor"
              stroke="white"
              strokeWidth={fontSize * 0.15}
              paintOrder="stroke"
              pointerEvents="none"
            >
              {(piece.number || piece.name || "?") +
                (lr ? ` ${lr}` : "") +
                (inst.flip180 ? " ↻" : "") +
                (inst.locked ? " 🔒" : "")}
            </text>
          </g>
        );
      })}
      {/* Flaws (FAB-02) */}
      {fabric.flaws.map((f) => (
        <g
          key={f.id}
          stroke={f.severity === "avoid" ? "#dc2626" : "#d97706"}
          strokeWidth={stroke * 1.5}
          fill="none"
        >
          <circle cx={f.x} cy={f.y} r={f.radius} />
          <line
            x1={f.x - f.radius * 0.7}
            y1={f.y - f.radius * 0.7}
            x2={f.x + f.radius * 0.7}
            y2={f.y + f.radius * 0.7}
          />
          <line
            x1={f.x - f.radius * 0.7}
            y1={f.y + f.radius * 0.7}
            x2={f.x + f.radius * 0.7}
            y2={f.y - f.radius * 0.7}
          />
        </g>
      ))}
      {/* Used length */}
      {used > 0 && (
        <g>
          <line
            x1={used}
            y1={-pad}
            x2={used}
            y2={W + pad * 0.5}
            stroke="#2563eb"
            strokeWidth={stroke * 1.5}
          />
          <text
            x={used + 4 / zoom}
            y={-pad * 0.6}
            fontSize={fontSize}
            fill="#2563eb"
          >
            {t("usedLength", { length: fmtLen(used, u) })}
          </text>
        </g>
      )}
      {shrinkageActive(fabric) && (
        <text
          x={0}
          y={-pad * 1.1}
          fontSize={fontSize}
          fill="#b45309"
          fontWeight="bold"
        >
          {t("shrinkActive", {
            length: fabric.shrinkLength,
            width: fabric.shrinkWidth,
          })}
        </text>
      )}
    </svg>
  );
}
