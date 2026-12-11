import { useEffect, useRef } from "react";

/**
 * A full-window canvas for patterns projected during calibration tools
 * (focus target, keystone rectangle, test square, crosshairs).
 * It ignores the pointer unless `interactive` is set.
 */
export default function ProjectionCanvas({
  draw,
  className,
  interactive = false,
  background,
  onPointerDown,
  onPointerMove,
  onPointerUp,
}: {
  draw: (ctx: CanvasRenderingContext2D) => void;
  className?: string;
  interactive?: boolean;
  /** Fill colour; transparent when omitted. */
  background?: string;
  onPointerDown?: (e: React.PointerEvent<HTMLCanvasElement>) => void;
  onPointerMove?: (e: React.PointerEvent<HTMLCanvasElement>) => void;
  onPointerUp?: (e: React.PointerEvent<HTMLCanvasElement>) => void;
}) {
  const ref = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    function render() {
      const canvas = ref.current;
      const ctx = canvas?.getContext("2d");
      if (!canvas || !ctx) return;
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      if (background) {
        ctx.fillStyle = background;
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }
      draw(ctx);
    }
    render();
    window.addEventListener("resize", render);
    return () => window.removeEventListener("resize", render);
  }, [draw, background]);

  return (
    <canvas
      ref={ref}
      className={`fixed inset-0 ${className ?? ""}`}
      style={{
        pointerEvents: interactive ? "auto" : "none",
        touchAction: "none",
      }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
    />
  );
}
