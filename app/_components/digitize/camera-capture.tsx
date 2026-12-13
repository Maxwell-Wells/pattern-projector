"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { RgbaImage } from "@/_lib/digitize/raster";

/** Live camera preview; "capture" returns the frame. Nothing is uploaded. */
export default function CameraCapture({
  onCapture,
  onClose,
}: {
  onCapture: (image: RgbaImage, name: string) => void;
  onClose: () => void;
}) {
  const t = useTranslations("DigitizePage");
  const videoRef = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let stream: MediaStream | null = null;
    let cancelled = false;
    navigator.mediaDevices
      ?.getUserMedia({
        video: {
          facingMode: "environment",
          width: { ideal: 4096 },
          height: { ideal: 3072 },
        },
      })
      .then((s) => {
        if (cancelled) {
          s.getTracks().forEach((tr) => tr.stop());
          return;
        }
        stream = s;
        if (videoRef.current) {
          videoRef.current.srcObject = s;
          videoRef.current.play().catch(() => {});
        }
      })
      .catch((e) => setError(String(e?.message ?? e)));
    if (!navigator.mediaDevices) setError(t("cameraUnavailable"));
    return () => {
      cancelled = true;
      stream?.getTracks().forEach((tr) => tr.stop());
    };
  }, [t]);

  function capture() {
    const v = videoRef.current;
    if (!v || !v.videoWidth) return;
    const canvas = document.createElement("canvas");
    canvas.width = v.videoWidth;
    canvas.height = v.videoHeight;
    const ctx = canvas.getContext("2d")!;
    ctx.drawImage(v, 0, 0);
    const data = ctx.getImageData(0, 0, canvas.width, canvas.height);
    onCapture(
      { width: data.width, height: data.height, data: data.data },
      `camera-${new Date().toISOString().slice(11, 19).replace(/:/g, "")}.jpg`,
    );
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/80 flex flex-col items-center justify-center gap-3 p-4">
      {error ? (
        <p className="text-white">{error}</p>
      ) : (
        <video
          ref={videoRef}
          className="max-h-[80vh] max-w-full rounded"
          playsInline
          muted
        />
      )}
      <div className="flex gap-2">
        <button
          type="button"
          className="px-4 py-2 rounded-lg bg-purple-700 text-white"
          onClick={capture}
          disabled={!!error}
        >
          {t("capture")}
        </button>
        <button
          type="button"
          className="px-4 py-2 rounded-lg bg-white text-black"
          onClick={onClose}
        >
          {t("close")}
        </button>
      </div>
    </div>
  );
}
