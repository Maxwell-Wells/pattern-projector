import { useCallback, useEffect, useRef, useState } from "react";
import { Gray, averageGray, grayFromRgba } from "@/_lib/camera/gray";

export type CameraStatus = "off" | "starting" | "on" | "error";

export interface Frame {
  rgba: Uint8ClampedArray;
  width: number;
  height: number;
}

/**
 * Webcam access through getUserMedia. Frames are read into an offscreen canvas
 * on demand; nothing is recorded, uploaded or stored.
 */
export function useCamera() {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [status, setStatus] = useState<CameraStatus>("off");
  const [error, setError] = useState<string | null>(null);
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [size, setSize] = useState<{ width: number; height: number } | null>(
    null,
  );

  const stop = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    setStatus("off");
    setSize(null);
  }, []);

  const start = useCallback(
    async (deviceId?: string | null) => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setError("unsupported");
        setStatus("error");
        return;
      }
      stop();
      setStatus("starting");
      setError(null);
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: {
            deviceId: deviceId ? { exact: deviceId } : undefined,
            width: { ideal: 1920 },
            height: { ideal: 1080 },
          },
        });
        streamRef.current = stream;
        const v = videoRef.current;
        if (v) {
          v.srcObject = stream;
          await v.play().catch(() => {});
        }
        setStatus("on");
        const track = stream.getVideoTracks()[0];
        const s = track.getSettings();
        if (s.width && s.height) setSize({ width: s.width, height: s.height });
        setDevices(
          (await navigator.mediaDevices.enumerateDevices()).filter(
            (d) => d.kind === "videoinput",
          ),
        );
      } catch (e) {
        setError(e instanceof Error ? e.name : String(e));
        setStatus("error");
      }
    },
    [stop],
  );

  useEffect(() => stop, [stop]);

  const grab = useCallback((): Frame | null => {
    const v = videoRef.current;
    if (!v || v.readyState < 2 || !v.videoWidth) return null;
    const c = (canvasRef.current ??= document.createElement("canvas"));
    c.width = v.videoWidth;
    c.height = v.videoHeight;
    const ctx = c.getContext("2d", { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(v, 0, 0);
    const img = ctx.getImageData(0, 0, c.width, c.height);
    return { rgba: img.data, width: c.width, height: c.height };
  }, []);

  const grabGray = useCallback((): Gray | null => {
    const f = grab();
    return f ? grayFromRgba(f.rgba, f.width, f.height) : null;
  }, [grab]);

  /** Several frames averaged, waiting `gapMs` between them. */
  const grabAveraged = useCallback(
    async (n = 3, gapMs = 80): Promise<Gray | null> => {
      const frames: Gray[] = [];
      for (let i = 0; i < n; i++) {
        const g = grabGray();
        if (g) frames.push(g);
        await new Promise((r) => setTimeout(r, gapMs));
      }
      return frames.length ? averageGray(frames) : null;
    },
    [grabGray],
  );

  return {
    videoRef,
    status,
    error,
    devices,
    size,
    start,
    stop,
    grab,
    grabGray,
    grabAveraged,
  };
}

export type CameraApi = ReturnType<typeof useCamera>;
