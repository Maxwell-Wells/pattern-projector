import { RgbaImage } from "./raster";

/** Browser-only helpers (canvas); everything stays on this device. */

export const MAX_PHOTO_SIDE = 4096;

export function rgbaToCanvas(image: RgbaImage): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = image.width;
  canvas.height = image.height;
  const data = new ImageData(
    new Uint8ClampedArray(image.data),
    image.width,
    image.height,
  );
  canvas.getContext("2d")!.putImageData(data, 0, 0);
  return canvas;
}

export function canvasToUrl(
  canvas: HTMLCanvasElement,
  type = "image/jpeg",
  quality = 0.92,
): Promise<string> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) =>
        blob ? resolve(URL.createObjectURL(blob)) : reject(new Error("encode")),
      type,
      quality,
    );
  });
}

/** Decodes a photo (honouring EXIF rotation), capping its longest side. */
export async function fileToRgba(
  file: File,
  maxSide = MAX_PHOTO_SIDE,
): Promise<RgbaImage> {
  const bitmap = await createImageBitmap(file);
  const s = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const w = Math.round(bitmap.width * s);
  const h = Math.round(bitmap.height * s);
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(bitmap, 0, 0, w, h);
  bitmap.close();
  const d = ctx.getImageData(0, 0, w, h);
  return { width: w, height: h, data: d.data };
}

/** JPEG data URL of a raster over a white background (for embedding in the SVG). */
export function rgbaToJpegDataUrl(image: RgbaImage, quality = 0.9): string {
  const src = rgbaToCanvas(image);
  const canvas = document.createElement("canvas");
  canvas.width = image.width;
  canvas.height = image.height;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(src, 0, 0);
  return canvas.toDataURL("image/jpeg", quality);
}
