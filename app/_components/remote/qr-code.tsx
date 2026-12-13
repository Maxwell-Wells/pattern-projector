import { useEffect, useMemo, useRef } from "react";
import { QrEcc, encodeQr } from "@/_lib/qr";

/**
 * Draws a QR code on a canvas. Always black on white with a 4-module quiet
 * zone so it scans in any theme.
 */
export default function QrCode({
  text,
  ecc = "L",
  size = 280,
  ariaLabel,
}: {
  text: string;
  ecc?: QrEcc;
  size?: number;
  ariaLabel: string;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const modules = useMemo(() => {
    try {
      return encodeQr(text, ecc);
    } catch {
      return null;
    }
  }, [text, ecc]);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || !modules) return;
    const quiet = 4;
    const n = modules.length + quiet * 2;
    const cell = Math.max(1, Math.floor(size / n));
    canvas.width = canvas.height = cell * n;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = "#000";
    modules.forEach((row, y) =>
      row.forEach((dark, x) => {
        if (dark)
          ctx.fillRect((x + quiet) * cell, (y + quiet) * cell, cell, cell);
      }),
    );
  }, [modules, size]);

  if (!modules) return null;
  return (
    <canvas
      ref={ref}
      role="img"
      aria-label={ariaLabel}
      style={{ width: size, height: size, imageRendering: "pixelated" }}
      className="mx-auto"
    />
  );
}
