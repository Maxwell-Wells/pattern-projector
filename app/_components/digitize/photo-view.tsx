"use client";

import { ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { Point } from "@/_lib/point";

interface View {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Zoomable, pannable picture with an SVG overlay in the picture's own
 * coordinates. Click places points; dragging pans; the wheel zooms.
 * `children` receives `px`, the size of one screen pixel in picture units, so
 * markers stay the same size on screen at any zoom.
 */
export default function PhotoView({
  href,
  width,
  height,
  onPoint,
  onHover,
  cursor = "crosshair",
  children,
  className,
  alt,
}: {
  href: string;
  width: number;
  height: number;
  onPoint?: (p: Point, e: React.PointerEvent, px: number) => void;
  onHover?: (p: Point | null) => void;
  cursor?: string;
  children?: (px: number) => ReactNode;
  className?: string;
  alt: string;
}) {
  const svgRef = useRef<SVGSVGElement>(null);
  const [view, setView] = useState<View>({ x: 0, y: 0, w: width, h: height });
  const [size, setSize] = useState({ w: 800, h: 600 });
  const drag = useRef<{
    x: number;
    y: number;
    view: View;
    moved: boolean;
  } | null>(null);

  useEffect(() => {
    setView({ x: 0, y: 0, w: width, h: height });
  }, [href, width, height]);

  useEffect(() => {
    const el = svgRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      setSize({ w: el.clientWidth || 800, h: el.clientHeight || 600 });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // meet-fit: one screen pixel in picture units
  const aspect = size.w / size.h;
  const vAspect = view.w / view.h;
  const fitW = vAspect > aspect ? view.w : view.h * aspect;
  const px = fitW / size.w;

  const toPicture = useCallback((clientX: number, clientY: number): Point => {
    const el = svgRef.current!;
    const m = el.getScreenCTM()!.inverse();
    const p = new DOMPoint(clientX, clientY).matrixTransform(m);
    return { x: p.x, y: p.y };
  }, []);

  useEffect(() => {
    const el = svgRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const p = toPicture(e.clientX, e.clientY);
      const f = Math.exp(e.deltaY * 0.0015);
      setView((v) => ({
        x: p.x - (p.x - v.x) * f,
        y: p.y - (p.y - v.y) * f,
        w: v.w * f,
        h: v.h * f,
      }));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [toPicture]);

  return (
    <svg
      ref={svgRef}
      role="img"
      aria-label={alt}
      className={`w-full h-full touch-none select-none bg-gray-200 dark:bg-gray-800 ${className ?? ""}`}
      style={{ cursor }}
      viewBox={`${view.x} ${view.y} ${view.w} ${view.h}`}
      onPointerDown={(e) => {
        (e.target as Element).setPointerCapture?.(e.pointerId);
        drag.current = { x: e.clientX, y: e.clientY, view, moved: false };
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (d) {
          const dx = e.clientX - d.x;
          const dy = e.clientY - d.y;
          if (Math.hypot(dx, dy) > 4) d.moved = true;
          if (d.moved) {
            setView({
              ...d.view,
              x: d.view.x - dx * px,
              y: d.view.y - dy * px,
            });
          }
        } else if (onHover) {
          onHover(toPicture(e.clientX, e.clientY));
        }
      }}
      onPointerUp={(e) => {
        const d = drag.current;
        drag.current = null;
        if (d && !d.moved && onPoint) {
          onPoint(toPicture(e.clientX, e.clientY), e, px);
        }
      }}
      onPointerLeave={() => onHover?.(null)}
    >
      <image
        href={href}
        x={0}
        y={0}
        width={width}
        height={height}
        preserveAspectRatio="none"
      />
      {children?.(px)}
    </svg>
  );
}
