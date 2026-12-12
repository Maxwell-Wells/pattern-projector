import { useRef, useState } from "react";
import { useTranslations } from "next-intl";

interface View {
  scale: number;
  x: number;
  y: number;
}
const HOME: View = { scale: 1, x: 0, y: 0 };
const MAX_SCALE = 8;

/**
 * Live picture of the mat. Pinch or wheel to zoom and drag to pan: this is a
 * local magnifier only and never sends anything to the projector.
 */
export default function ThumbnailViewer({
  thumb,
  filter,
}: {
  thumb: { url: string; width: number; height: number } | null;
  filter: string;
}) {
  const t = useTranslations("RemotePage");
  const [view, setView] = useState<View>(HOME);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const last = useRef<{ dist: number; cx: number; cy: number } | null>(null);
  const box = useRef<HTMLDivElement>(null);

  const clamp = (v: View): View => {
    const el = box.current;
    if (!el) return v;
    const scale = Math.min(MAX_SCALE, Math.max(1, v.scale));
    const w = el.clientWidth;
    const h = el.clientHeight;
    const limX = (w * (scale - 1)) / 2;
    const limY = (h * (scale - 1)) / 2;
    return {
      scale,
      x: Math.min(limX, Math.max(-limX, v.x)),
      y: Math.min(limY, Math.max(-limY, v.y)),
    };
  };

  function gesture() {
    const pts = Array.from(pointers.current.values());
    if (pts.length === 0) return null;
    const cx = pts.reduce((s, p) => s + p.x, 0) / pts.length;
    const cy = pts.reduce((s, p) => s + p.y, 0) / pts.length;
    const dist =
      pts.length >= 2
        ? Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y)
        : 0;
    return { dist, cx, cy };
  }

  function onDown(e: React.PointerEvent) {
    e.currentTarget.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    last.current = gesture();
  }
  function onMove(e: React.PointerEvent) {
    if (!pointers.current.has(e.pointerId)) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const g = gesture();
    const prev = last.current;
    last.current = g;
    if (!g || !prev) return;
    setView((v) => {
      const ratio = g.dist > 0 && prev.dist > 0 ? g.dist / prev.dist : 1;
      return clamp({
        scale: v.scale * ratio,
        x: v.x + (g.cx - prev.cx),
        y: v.y + (g.cy - prev.cy),
      });
    });
  }
  function onUp(e: React.PointerEvent) {
    pointers.current.delete(e.pointerId);
    last.current = gesture();
  }
  function onWheel(e: React.WheelEvent) {
    setView((v) =>
      clamp({ ...v, scale: v.scale * (e.deltaY < 0 ? 1.15 : 1 / 1.15) }),
    );
  }

  return (
    <div className="flex flex-col gap-1">
      <div
        ref={box}
        className="relative w-full touch-none overflow-hidden rounded-xl border-2 border-black bg-white"
        style={{
          aspectRatio: thumb ? `${thumb.width} / ${thumb.height}` : "4 / 3",
          background: filter === "none" ? "#fff" : "#fff",
        }}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        onWheel={onWheel}
        aria-label={t("thumbnailHint")}
      >
        {thumb ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={thumb.url}
            alt={t("thumbnail")}
            draggable={false}
            className="h-full w-full select-none"
            style={{
              filter,
              transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})`,
              transformOrigin: "center",
            }}
          />
        ) : (
          <p className="p-4 text-center text-gray-600">
            {t("thumbnailWaiting")}
          </p>
        )}
      </div>
      <div className="flex items-center justify-between text-xs text-gray-700">
        <span>{t("thumbnailHint")}</span>
        {view.scale > 1 && (
          <button
            type="button"
            className="rounded border border-black px-2 py-1 font-semibold"
            onClick={() => setView(HOME)}
          >
            {t("resetZoom")}
          </button>
        )}
      </div>
    </div>
  );
}
