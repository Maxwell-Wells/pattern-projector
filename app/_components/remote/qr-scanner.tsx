import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/_components/buttons/button";

interface DetectedBarcode {
  rawValue: string;
}
interface BarcodeDetectorLike {
  detect(source: CanvasImageSource): Promise<DetectedBarcode[]>;
}
type BarcodeDetectorCtor = new (opts?: {
  formats?: string[];
}) => BarcodeDetectorLike;

function detectorCtor(): BarcodeDetectorCtor | null {
  if (typeof window === "undefined") return null;
  return (
    (window as unknown as { BarcodeDetector?: BarcodeDetectorCtor })
      .BarcodeDetector ?? null
  );
}

/** True where the browser can scan QR codes from a camera by itself. */
export function qrScanningSupported(): boolean {
  return (
    detectorCtor() !== null &&
    typeof navigator !== "undefined" &&
    !!navigator.mediaDevices?.getUserMedia
  );
}

/**
 * Live camera preview that calls onCode when a QR code is read. Uses the
 * browser's BarcodeDetector, so no image leaves the device.
 */
export default function QrScanner({
  onCode,
  onClose,
}: {
  onCode: (text: string) => void;
  onClose: () => void;
}) {
  const t = useTranslations("Remote");
  const videoRef = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState<string | null>(null);
  const onCodeRef = useRef(onCode);
  onCodeRef.current = onCode;

  useEffect(() => {
    let stopped = false;
    let stream: MediaStream | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const Ctor = detectorCtor();
    if (!Ctor) {
      setError(t("scanUnsupported"));
      return;
    }
    const detector = new Ctor({ formats: ["qr_code"] });

    async function start() {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "environment" },
        });
      } catch {
        setError(t("cameraDenied"));
        return;
      }
      if (stopped) {
        stream.getTracks().forEach((tr) => tr.stop());
        return;
      }
      const video = videoRef.current;
      if (!video) return;
      video.srcObject = stream;
      await video.play().catch(() => {});
      const loop = async () => {
        if (stopped) return;
        try {
          const codes = await detector.detect(video);
          if (codes.length > 0) {
            onCodeRef.current(codes[0].rawValue);
            return;
          }
        } catch {}
        timer = setTimeout(loop, 250);
      };
      loop();
    }
    start();
    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
      stream?.getTracks().forEach((tr) => tr.stop());
    };
  }, [t]);

  return (
    <div className="flex flex-col items-center gap-2">
      {error ? (
        <p className="text-sm text-red-700">{error}</p>
      ) : (
        <video
          ref={videoRef}
          muted
          playsInline
          className="w-full max-w-xs rounded border border-gray-400 bg-black"
        />
      )}
      <Button onClick={onClose}>{t("stopScan")}</Button>
    </div>
  );
}
