"use client";

/**
 * Projection of the niche modes, drawn inside the whole-page transform but in
 * table px (an inverse group transform), so physical things (hide outline,
 * zones, flaws, arrows, stitching holes) are true to the table. Strokes and
 * fills follow the theme; warnings use red.
 */
import { ReactNode, useMemo } from "react";
import { useNicheT } from "./niche-text";
import { usePieces } from "@/_hooks/use-pieces";
import { useNiche } from "@/_hooks/use-niche";
import {
  invert,
  toCssMatrix,
  centroid,
  signedArea,
} from "@/_lib/pieces/geometry";
import { Piece, Pt } from "@/_lib/pieces";
import {
  Footprint,
  Issue,
  bevelLabel,
  cornerMarks,
  edgeLabelPose,
  insetPolygon,
  mmToTablePx,
  stitchHoles,
} from "@/_lib/niche";
import { Theme, fillColor, strokeColor } from "@/_lib/display-settings";

const WARN = "#dc2626";
const DRAFT = "#9333ea";

const poly = (pts: Pt[]) => pts.map((p) => `${p.x},${p.y}`).join(" ");

function Arrow({
  from,
  to,
  both,
  stroke,
  fill,
  label,
}: {
  from: Pt;
  to: Pt;
  both: boolean;
  stroke: string;
  fill: string;
  label: string;
}) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  const h = 22;
  const head = (tip: Pt, s: number) => {
    const bx = tip.x - ux * h * s;
    const by = tip.y - uy * h * s;
    return `M${tip.x} ${tip.y}L${bx - uy * h * 0.45} ${by + ux * h * 0.45}L${bx + uy * h * 0.45} ${by - ux * h * 0.45}Z`;
  };
  let angle = (Math.atan2(dy, dx) * 180) / Math.PI;
  if (angle > 90) angle -= 180;
  if (angle <= -90) angle += 180;
  const mid = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 };
  return (
    <g>
      <line
        x1={from.x}
        y1={from.y}
        x2={to.x}
        y2={to.y}
        stroke={fill}
        strokeWidth={9}
      />
      <line
        x1={from.x}
        y1={from.y}
        x2={to.x}
        y2={to.y}
        stroke={stroke}
        strokeWidth={4}
      />
      <path d={head(to, 1)} fill={stroke} stroke={fill} strokeWidth={2} />
      {both && (
        <path d={head(from, -1)} fill={stroke} stroke={fill} strokeWidth={2} />
      )}
      <text
        x={mid.x}
        y={mid.y}
        transform={`rotate(${angle} ${mid.x} ${mid.y}) translate(0 -10)`}
        textAnchor="middle"
        fontFamily="sans-serif"
        fontWeight="bold"
        fontSize={16}
        fill={stroke}
        stroke={fill}
        strokeWidth={3}
        paintOrder="stroke"
      >
        {label}
      </text>
    </g>
  );
}

function Label({
  at,
  text,
  stroke,
  fill,
  size = 16,
  color,
}: {
  at: Pt;
  text: string;
  stroke: string;
  fill: string;
  size?: number;
  color?: string;
}) {
  return (
    <text
      x={at.x}
      y={at.y}
      textAnchor="middle"
      fontFamily="sans-serif"
      fontWeight="bold"
      fontSize={size}
      fill={color ?? stroke}
      stroke={fill}
      strokeWidth={size * 0.2}
      paintOrder="stroke"
    >
      {text}
    </text>
  );
}

export default function NicheLayer({ theme }: { theme: Theme }) {
  const t = useNicheT();
  const pieces = usePieces();
  const niche = useNiche();
  const { settings, doc, footprints, issues, draft, tool, highlight } = niche;
  const stroke = strokeColor(theme);
  const fill = fillColor(theme);
  const m = settings.modes;
  const leather = m.leather;
  const hideShown = (m.leather || m.outline) && settings.outline.showOutline;

  const byPiece = useMemo(() => {
    const map = new Map<string, Piece>();
    for (const p of pieces.pieces) map.set(p.id, p);
    return map;
  }, [pieces.pieces]);
  const issuesByPiece = useMemo(() => {
    const map = new Map<string, Issue[]>();
    for (const i of issues)
      map.set(i.pieceId, [...(map.get(i.pieceId) ?? []), i]);
    return map;
  }, [issues]);

  let inv = "matrix(1,0,0,1,0,0)";
  try {
    inv = toCssMatrix(invert(pieces.global));
  } catch {}

  const parts: ReactNode[] = [];

  // Hide outline
  if (hideShown && doc.hide) {
    parts.push(
      <g key="hide">
        <polygon
          points={poly(doc.hide)}
          fill="none"
          stroke={fill}
          strokeWidth={8}
        />
        <polygon
          points={poly(doc.hide)}
          fill="none"
          stroke={stroke}
          strokeWidth={3}
          strokeDasharray="18 6 3 6"
        />
        <Label
          at={centroid(doc.hide)}
          text={t("hideLabel")}
          stroke={stroke}
          fill={fill}
          size={14}
        />
      </g>,
    );
  }

  // Quality zones
  if (leather && settings.leather.showZones) {
    for (const z of doc.zones) {
      const c = centroid(z.points);
      parts.push(
        <g key={z.id}>
          <polygon
            points={poly(z.points)}
            fill={
              z.kind === "avoid"
                ? "url(#niche-hatch)"
                : z.kind === "prime"
                  ? stroke
                  : "none"
            }
            fillOpacity={z.kind === "prime" ? 0.1 : 1}
            stroke={z.kind === "avoid" ? WARN : stroke}
            strokeWidth={z.kind === "avoid" ? 4 : 3}
            strokeDasharray={
              z.kind === "secondary"
                ? "14 8"
                : z.kind === "avoid"
                  ? "4 4"
                  : undefined
            }
          />
          <Label
            at={c}
            text={t(`zone.${z.kind}`).toUpperCase()}
            stroke={stroke}
            fill={fill}
            size={16}
            color={z.kind === "avoid" ? WARN : undefined}
          />
        </g>,
      );
    }
  }

  // Flaws
  if (leather && settings.leather.showFlaws) {
    for (const f of doc.flaws) {
      parts.push(
        <g key={f.id}>
          <circle
            cx={f.at.x}
            cy={f.at.y}
            r={f.radius}
            fill="none"
            stroke={fill}
            strokeWidth={6}
          />
          <circle
            cx={f.at.x}
            cy={f.at.y}
            r={f.radius}
            fill="none"
            stroke={WARN}
            strokeWidth={3}
            strokeDasharray={f.hiddenOk ? "6 4" : undefined}
          />
          <path
            d={`M${f.at.x - 6} ${f.at.y - 6}L${f.at.x + 6} ${f.at.y + 6}M${f.at.x + 6} ${f.at.y - 6}L${f.at.x - 6} ${f.at.y + 6}`}
            stroke={WARN}
            strokeWidth={3}
          />
          <Label
            at={{ x: f.at.x, y: f.at.y - f.radius - 6 }}
            text={f.hiddenOk ? t("flawHiddenOk") : t("flawLabel")}
            stroke={stroke}
            fill={fill}
            size={13}
            color={WARN}
          />
        </g>,
      );
    }
  }

  // Backbone / stretch arrows
  if (leather && settings.leather.showArrows) {
    for (const a of doc.arrows) {
      parts.push(
        <Arrow
          key={a.id}
          from={a.from}
          to={a.to}
          both={a.kind === "stretch"}
          stroke={stroke}
          fill={fill}
          label={t(`arrow.${a.kind}`).toUpperCase()}
        />,
      );
    }
  }

  // Per-piece overlays
  const focus = pieces.state.focus;
  const selectedId = pieces.state.selectedId;
  for (const fp of footprints as Footprint[]) {
    const piece = byPiece.get(fp.id);
    if (!piece || fp.outline.length < 3) continue;
    if (!niche.isVisible(piece)) continue;
    if (focus && fp.id !== selectedId && pieces.settings.focusOthers === "hide")
      continue;
    const opacity = focus && fp.id !== selectedId ? 0.15 : 1;
    const own = issuesByPiece.get(fp.id) ?? [];
    const c = centroid(fp.outline);
    const nodes: ReactNode[] = [];

    if (own.length > 0) {
      nodes.push(
        <g key="warn">
          <polygon
            points={poly(fp.outline)}
            fill="none"
            stroke={fill}
            strokeWidth={9}
          />
          <polygon
            points={poly(fp.outline)}
            fill="none"
            stroke={WARN}
            strokeWidth={5}
            strokeDasharray="14 8"
          />
          {[...new Set(own.map((i) => i.type))].map((type, i) => (
            <Label
              key={type}
              at={{ x: c.x, y: c.y + 56 + i * 22 }}
              text={`⚠ ${t(`issue.${type}`)}`}
              stroke={stroke}
              fill={fill}
              size={18}
              color={WARN}
            />
          ))}
        </g>,
      );
    }

    if (
      leather &&
      settings.leather.showStitch &&
      piece.niche?.stitch !== false
    ) {
      const layout = stitchHoles(
        fp.outline,
        mmToTablePx(settings.leather.stitchInsetMm),
        {
          pitch: mmToTablePx(settings.leather.stitchPitchMm),
          fit: settings.leather.stitchFit,
        },
      );
      if (layout) {
        nodes.push(
          <g key="stitch">
            <polygon
              points={poly(layout.line)}
              fill="none"
              stroke={fill}
              strokeWidth={4}
            />
            <polygon
              points={poly(layout.line)}
              fill="none"
              stroke={stroke}
              strokeWidth={1.5}
              strokeDasharray="10 5"
            />
            {layout.holes.map((h, i) => (
              <circle
                key={i}
                cx={h.point.x}
                cy={h.point.y}
                r={mmToTablePx(h.corner ? 0.9 : 0.7)}
                fill={stroke}
                stroke={fill}
                strokeWidth={1}
              />
            ))}
          </g>,
        );
      } else {
        nodes.push(
          <Label
            key="stitchFail"
            at={{ x: c.x, y: c.y - 40 }}
            text={`⚠ ${t("stitchTooSmall")}`}
            stroke={stroke}
            fill={fill}
            size={14}
            color={WARN}
          />,
        );
      }
    }

    if (leather && settings.leather.noPinHints) {
      nodes.push(
        <g key="nopin">
          {cornerMarks(fp.outline).map((p, i) => (
            <path
              key={i}
              d={`M${p.x - 7} ${p.y}H${p.x + 7}M${p.x} ${p.y - 7}V${p.y + 7}`}
              stroke={stroke}
              strokeWidth={2.5}
            />
          ))}
          <Label
            at={{ x: c.x, y: Math.max(...fp.outline.map((q) => q.y)) - 50 }}
            text={t("noPinLabel")}
            stroke={stroke}
            fill={fill}
            size={13}
          />
        </g>,
      );
    }

    // Foam bevel annotations along edges
    if (m.foam && settings.foam.showBevels && piece.niche?.bevels?.length) {
      const pos = signedArea(fp.outline) > 0;
      for (const b of piece.niche.bevels) {
        const a = fp.outline[b.edge];
        const z = fp.outline[(b.edge + 1) % fp.outline.length];
        if (!a || !z) continue;
        const pose = edgeLabelPose(a, z, 30, pos);
        const hl = highlight?.pieceId === fp.id && highlight.edge === b.edge;
        nodes.push(
          <g key={`bevel${b.edge}`}>
            <line
              x1={a.x}
              y1={a.y}
              x2={z.x}
              y2={z.y}
              stroke={fill}
              strokeWidth={hl ? 10 : 6}
            />
            <line
              x1={a.x}
              y1={a.y}
              x2={z.x}
              y2={z.y}
              stroke={hl ? DRAFT : stroke}
              strokeWidth={hl ? 5 : 2.5}
              strokeDasharray="12 5"
            />
            <g
              transform={`translate(${pose.point.x} ${pose.point.y}) rotate(${pose.angle})`}
            >
              <Label
                at={{ x: 0, y: 5 }}
                text={bevelLabel(b)}
                stroke={stroke}
                fill={fill}
                size={16}
              />
            </g>
          </g>,
        );
      }
    }
    if (
      m.foam &&
      highlight?.pieceId === fp.id &&
      !piece.niche?.bevels?.some((b) => b.edge === highlight.edge)
    ) {
      const a = fp.outline[highlight.edge];
      const z = fp.outline[(highlight.edge + 1) % fp.outline.length];
      if (a && z)
        nodes.push(
          <line
            key="hl"
            x1={a.x}
            y1={a.y}
            x2={z.x}
            y2={z.y}
            stroke={DRAFT}
            strokeWidth={5}
            strokeDasharray="12 5"
          />,
        );
    }

    // Fussy-cut window: centring crosshair and finished square
    if (m.quilting && piece.niche?.crosshair && fp.outline.length === 4) {
      const [p0, p1, p2, p3] = fp.outline;
      const mid = (a: Pt, b: Pt) => ({
        x: (a.x + b.x) / 2,
        y: (a.y + b.y) / 2,
      });
      const l1 = [mid(p0, p1), mid(p2, p3)];
      const l2 = [mid(p1, p2), mid(p3, p0)];
      const cutSide =
        piece.source.kind === "shape" && piece.source.shape.type === "rectangle"
          ? piece.source.shape.width
          : 0;
      const side = Math.hypot(p1.x - p0.x, p1.y - p0.y);
      const finished = piece.niche.finishedSize ?? 0;
      let inner: Pt[] | null = null;
      if (cutSide > 0 && finished > 0 && finished < cutSide) {
        inner = insetPolygon(
          fp.outline,
          ((cutSide - finished) / 2) * (side / cutSide),
        );
      }
      nodes.push(
        <g key="fussy">
          {[l1, l2].map((l, i) => (
            <g key={i}>
              <line
                x1={l[0].x}
                y1={l[0].y}
                x2={l[1].x}
                y2={l[1].y}
                stroke={fill}
                strokeWidth={5}
              />
              <line
                x1={l[0].x}
                y1={l[0].y}
                x2={l[1].x}
                y2={l[1].y}
                stroke={stroke}
                strokeWidth={1.5}
              />
            </g>
          ))}
          <circle
            cx={c.x}
            cy={c.y}
            r={7}
            fill="none"
            stroke={stroke}
            strokeWidth={2}
          />
          {inner && (
            <polygon
              points={poly(inner)}
              fill="none"
              stroke={stroke}
              strokeWidth={2}
              strokeDasharray="8 5"
            />
          )}
        </g>,
      );
    }

    if (nodes.length) {
      parts.push(
        <g key={`p${fp.id}`} opacity={opacity}>
          {nodes}
        </g>,
      );
    }
  }

  // Drafts of the tracing tools
  if (draft.length > 0 && tool !== "none") {
    parts.push(
      <g key="draft">
        <polyline
          points={poly(draft)}
          fill={
            tool === "hide" || tool === "zone"
              ? "rgba(147,51,234,0.12)"
              : "none"
          }
          stroke={DRAFT}
          strokeWidth={3}
          strokeDasharray="8 4"
        />
        {draft.map((p, i) => (
          <circle key={i} cx={p.x} cy={p.y} r={i === 0 ? 9 : 5} fill={DRAFT} />
        ))}
      </g>,
    );
  }

  if (parts.length === 0) return null;
  return (
    <div
      className="absolute left-0 top-0 pointer-events-none"
      style={{ width: 0, height: 0 }}
    >
      <svg
        className="absolute left-0 top-0"
        width={1}
        height={1}
        style={{ overflow: "visible" }}
      >
        <defs>
          <pattern
            id="niche-hatch"
            patternUnits="userSpaceOnUse"
            width={14}
            height={14}
            patternTransform="rotate(45)"
          >
            <line x1={0} y1={0} x2={0} y2={14} stroke={WARN} strokeWidth={3} />
          </pattern>
        </defs>
        <g transform={inv}>{parts}</g>
      </svg>
    </div>
  );
}
