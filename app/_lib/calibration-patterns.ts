/**
 * Canvas drawing for calibration patterns projected on the table: the focus
 * target, the keystone rectangle, the true-scale test square and reference
 * mark crosshairs. Everything is drawn in the theme stroke colour.
 */
import Matrix from "ml-matrix";
import { Point } from "@/_lib/point";
import { transformPoint } from "@/_lib/geometry";
import { CM } from "@/_lib/unit";
import { orientationLayout } from "@/_lib/calibration-guide";

/** Side of the verification square in calibration units: 10 cm or 4 in. */
export function testSquareSide(unitOfMeasure: string): number {
  return unitOfMeasure === CM ? 10 : 4;
}

export function testSquareLabel(unitOfMeasure: string): string {
  return unitOfMeasure === CM ? "10 cm" : "4 in";
}

function line(ctx: CanvasRenderingContext2D, a: Point, b: Point) {
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  ctx.stroke();
}

/** Siemens star plus fine line gratings at the centre and the four corners. */
export function drawFocusTarget(
  ctx: CanvasRenderingContext2D,
  color: string,
): void {
  const { width, height } = ctx.canvas;
  ctx.save();
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  const r = Math.min(width, height) * 0.12;
  const star = (c: Point, radius: number) => {
    const spokes = 36;
    for (let i = 0; i < spokes; i++) {
      const a0 = (i * 2 * Math.PI) / spokes;
      const a1 = ((i + 0.5) * 2 * Math.PI) / spokes;
      ctx.beginPath();
      ctx.moveTo(c.x, c.y);
      ctx.arc(c.x, c.y, radius, a0, a1);
      ctx.closePath();
      ctx.fill();
    }
    ctx.lineWidth = 1;
    for (let k = 0; k < 6; k++) {
      // 1 px line gratings around the star
      line(
        ctx,
        { x: c.x - radius, y: c.y + radius + 10 + k * 3 },
        { x: c.x + radius, y: c.y + radius + 10 + k * 3 },
      );
    }
  };
  star({ x: width / 2, y: height / 2 }, r);
  const cr = r * 0.5;
  const m = cr + 20;
  star({ x: m, y: m }, cr);
  star({ x: width - m, y: m }, cr);
  star({ x: m, y: height - m - 30 }, cr);
  star({ x: width - m, y: height - m - 30 }, cr);
  ctx.font = "14px sans-serif";
  ctx.fillText("Aa Bb 0123456789", width / 2 - 60, height / 2 - r - 12);
  ctx.restore();
}

/** A screen-aligned rectangle with diagonals and centre lines. */
export function drawKeystoneRectangle(
  ctx: CanvasRenderingContext2D,
  color: string,
): void {
  const { width, height } = ctx.canvas;
  const inset = Math.min(width, height) * 0.06;
  const corners = [
    { x: inset, y: inset },
    { x: width - inset, y: inset },
    { x: width - inset, y: height - inset },
    { x: inset, y: height - inset },
  ];
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 3;
  ctx.beginPath();
  corners.forEach((c) => ctx.lineTo(c.x, c.y));
  ctx.closePath();
  ctx.stroke();
  ctx.lineWidth = 1;
  line(ctx, corners[0], corners[2]);
  line(ctx, corners[1], corners[3]);
  ctx.setLineDash([8, 8]);
  line(ctx, { x: width / 2, y: inset }, { x: width / 2, y: height - inset });
  line(ctx, { x: inset, y: height / 2 }, { x: width - inset, y: height / 2 });
  ctx.restore();
}

/**
 * The verification square: `side` units across, centred on `center`, drawn
 * through `unitsToScreen` (a calibration homography in units). Includes centre
 * crosshairs and edge ticks every unit so a ruler can be laid on it.
 */
export function drawTestSquare(
  ctx: CanvasRenderingContext2D,
  unitsToScreen: Matrix,
  center: Point,
  side: number,
  label: string,
  color: string,
): void {
  const h = side / 2;
  const T = (p: Point) => transformPoint(p, unitsToScreen);
  const c = [
    { x: center.x - h, y: center.y - h },
    { x: center.x + h, y: center.y - h },
    { x: center.x + h, y: center.y + h },
    { x: center.x - h, y: center.y + h },
  ];
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 2;
  ctx.beginPath();
  c.forEach((p) => {
    const q = T(p);
    ctx.lineTo(q.x, q.y);
  });
  ctx.closePath();
  ctx.stroke();
  ctx.lineWidth = 1;
  line(
    ctx,
    T({ x: center.x - h, y: center.y }),
    T({ x: center.x + h, y: center.y }),
  );
  line(
    ctx,
    T({ x: center.x, y: center.y - h }),
    T({ x: center.x, y: center.y + h }),
  );
  // Ticks every unit along each edge, pointing inwards.
  const tick = side * 0.04;
  for (let i = 1; i < side; i++) {
    const x = center.x - h + i;
    const y = center.y - h + i;
    line(ctx, T({ x, y: center.y - h }), T({ x, y: center.y - h + tick }));
    line(ctx, T({ x, y: center.y + h }), T({ x, y: center.y + h - tick }));
    line(ctx, T({ x: center.x - h, y }), T({ x: center.x - h + tick, y }));
    line(ctx, T({ x: center.x + h, y }), T({ x: center.x + h - tick, y }));
  }
  ctx.font = "24px sans-serif";
  const labelPos = T({ x: center.x, y: center.y + h });
  const w = ctx.measureText(label).width;
  ctx.fillText(label, labelPos.x - w / 2, labelPos.y + 30);
  ctx.restore();
}

/**
 * A crosshair for a reference mark at `p` (units): arms `arm` units long and a
 * small circle, plus the mark's label.
 */
export function drawCrosshair(
  ctx: CanvasRenderingContext2D,
  unitsToScreen: Matrix,
  p: Point,
  arm: number,
  label: string,
  color: string,
  selected: boolean,
): void {
  const T = (q: Point) => transformPoint(q, unitsToScreen);
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = selected ? 3 : 1.5;
  line(ctx, T({ x: p.x - arm, y: p.y }), T({ x: p.x + arm, y: p.y }));
  line(ctx, T({ x: p.x, y: p.y - arm }), T({ x: p.x, y: p.y + arm }));
  const c = T(p);
  const edge = T({ x: p.x + arm * 0.35, y: p.y });
  ctx.beginPath();
  ctx.arc(c.x, c.y, Math.hypot(edge.x - c.x, edge.y - c.y), 0, 2 * Math.PI);
  ctx.stroke();
  ctx.font = "bold 22px sans-serif";
  const lp = T({ x: p.x + arm * 0.5, y: p.y - arm * 0.5 });
  ctx.fillText(label, lp.x, lp.y);
  ctx.restore();
}

/**
 * Orientation check: a sentence, a "TOP" label and an arrow to the right.
 * None of it is symmetric, so a mirrored (rear / ceiling mode) or upside-down
 * projection reads backwards on the table.
 */
export function drawOrientationCheck(
  ctx: CanvasRenderingContext2D,
  color: string,
  labels: { text: string; top: string; right: string },
): void {
  const { width, height } = ctx.canvas;
  const l = orientationLayout(width, height);
  ctx.save();
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = `bold ${l.fontSize}px sans-serif`;
  ctx.fillText(labels.text, l.text.x, l.text.y, width * 0.9);
  ctx.font = `bold ${Math.round(l.fontSize * 0.7)}px sans-serif`;
  ctx.fillText(labels.top, l.topLabel.x, l.topLabel.y);
  ctx.font = `${Math.round(l.fontSize * 0.5)}px sans-serif`;
  ctx.textBaseline = "bottom";
  ctx.fillText(labels.right, l.rightLabel.x, l.rightLabel.y);
  const [from, to] = l.arrow;
  const head = l.fontSize * 0.6;
  ctx.lineWidth = Math.max(4, l.fontSize * 0.12);
  line(ctx, from, to);
  ctx.beginPath();
  ctx.moveTo(to.x + ctx.lineWidth, to.y);
  ctx.lineTo(to.x - head, to.y - head * 0.6);
  ctx.lineTo(to.x - head, to.y + head * 0.6);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}
