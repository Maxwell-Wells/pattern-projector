"use client";

import { useEffect, useRef, useState } from "react";
import Matrix, { inverse } from "ml-matrix";
import { useTransformContext } from "@/_hooks/use-transform-context";
import { transformPoint } from "@/_lib/geometry";
import {
  AnnotationTool,
  Stroke,
  THEME_COLOR,
  currentSlide,
  simplifyPoints,
  spotlightBackground,
  strokeAlpha,
  strokeWidth,
} from "@/_lib/annotations";
import { Point } from "@/_lib/point";
import { DisplaySettings, strokeColor } from "@/_lib/display-settings";
import { Teaching } from "@/_hooks/use-teaching";

function drawStroke(
  ctx: CanvasRenderingContext2D,
  stroke: Stroke,
  patternToClient: Matrix,
  themeColor: string,
) {
  const pts = stroke.points.map((p) => transformPoint(p, patternToClient));
  if (pts.length === 0) return;
  ctx.save();
  ctx.globalAlpha = strokeAlpha(stroke.tool);
  ctx.strokeStyle = stroke.color === THEME_COLOR ? themeColor : stroke.color;
  ctx.fillStyle = ctx.strokeStyle;
  ctx.lineWidth = strokeWidth(stroke.tool);
  ctx.lineCap = stroke.tool === AnnotationTool.Highlighter ? "butt" : "round";
  ctx.lineJoin = "round";
  if (pts.length === 1) {
    ctx.beginPath();
    ctx.arc(pts[0].x, pts[0].y, ctx.lineWidth / 2, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Freehand annotations drawn in pattern space (LRN-04), plus the spotlight.
 * Must be rendered inside `Transformable`.
 */
export default function TeachingLayer({
  teaching,
  perspective,
  calibrationTransform,
  displaySettings,
}: {
  teaching: Teaching;
  perspective: Matrix;
  calibrationTransform: Matrix;
  displaySettings: DisplaySettings;
}) {
  const transform = useTransformContext();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [live, setLive] = useState<Stroke | null>(null);
  const liveRef = useRef<Stroke | null>(null);
  const [cursor, setCursor] = useState<Point>({ x: -1000, y: -1000 });

  const drawing =
    teaching.active &&
    (teaching.tool === AnnotationTool.Pen ||
      teaching.tool === AnnotationTool.Highlighter);
  const slide = currentSlide(teaching.lesson);

  function toPattern(e: React.PointerEvent): Point {
    const mat = transformPoint({ x: e.clientX, y: e.clientY }, perspective);
    return transformPoint(mat, inverse(transform));
  }

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const patternToClient = calibrationTransform.mmul(transform);
    const theme = strokeColor(displaySettings.theme);
    for (const s of slide.strokes) drawStroke(ctx, s, patternToClient, theme);
    if (live) drawStroke(ctx, live, patternToClient, theme);
  }, [slide, live, transform, calibrationTransform, displaySettings.theme]);

  useEffect(() => {
    if (!teaching.active || !teaching.spotlight) return;
    const move = (e: PointerEvent) =>
      setCursor({ x: e.clientX, y: e.clientY });
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerdown", move);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerdown", move);
    };
  }, [teaching.active, teaching.spotlight]);

  function handleDown(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!drawing) return;
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    const stroke = {
      tool: teaching.tool as Stroke["tool"],
      color: teaching.color,
      points: [toPattern(e)],
    };
    liveRef.current = stroke;
    setLive(stroke);
  }

  function handleMove(e: React.PointerEvent<HTMLCanvasElement>) {
    const stroke = liveRef.current;
    if (!stroke) return;
    e.preventDefault();
    e.stopPropagation();
    const next = { ...stroke, points: [...stroke.points, toPattern(e)] };
    liveRef.current = next;
    setLive(next);
  }

  function handleUp(e: React.PointerEvent<HTMLCanvasElement>) {
    const stroke = liveRef.current;
    if (!stroke) return;
    e.stopPropagation();
    liveRef.current = null;
    setLive(null);
    teaching.addStroke({ ...stroke, points: simplifyPoints(stroke.points) });
  }

  return (
    <>
      <canvas
        ref={canvasRef}
        data-testid="teaching-canvas"
        className={`absolute top-0 left-0 w-full h-full z-[20] ${drawing ? "cursor-crosshair" : "pointer-events-none"}`}
        onPointerDown={handleDown}
        onPointerMove={handleMove}
        onPointerUp={handleUp}
        onPointerCancel={handleUp}
      />
      {teaching.active && teaching.spotlight && (
        <div
          data-testid="spotlight"
          className="pointer-events-none absolute inset-0 z-[30]"
          style={{
            background: spotlightBackground(cursor, teaching.spotlightRadius),
          }}
        />
      )}
    </>
  );
}
