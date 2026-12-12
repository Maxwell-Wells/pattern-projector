/** Browser-only image helpers: first-page thumbnails and photo downscaling. */

const THUMB_PX = 320;

function canvasToBlob(c: HTMLCanvasElement, q = 0.8): Promise<Blob | null> {
  return new Promise((res) => c.toBlob(res, "image/jpeg", q));
}

/** Render the first page of a PDF or an SVG as a JPEG thumbnail. */
export async function makeThumbnail(
  file: Blob,
  name: string,
): Promise<Blob | null> {
  try {
    if (/\.svg$/i.test(name) || file.type === "image/svg+xml") {
      const url = URL.createObjectURL(file);
      const img = new Image();
      await new Promise<void>((ok, bad) => {
        img.onload = () => ok();
        img.onerror = () => bad();
        img.src = url;
      });
      const scale =
        THUMB_PX / Math.max(img.naturalWidth || 1, img.naturalHeight || 1);
      const c = document.createElement("canvas");
      c.width = Math.max(1, Math.round((img.naturalWidth || THUMB_PX) * scale));
      c.height = Math.max(
        1,
        Math.round((img.naturalHeight || THUMB_PX) * scale),
      );
      const ctx = c.getContext("2d")!;
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      return canvasToBlob(c);
    }
    const { pdfjs } = await import("react-pdf");
    if (!pdfjs.GlobalWorkerOptions.workerSrc) {
      pdfjs.GlobalWorkerOptions.workerSrc = new URL(
        "pdfjs-dist/build/pdf.worker.min.js",
        import.meta.url,
      ).toString();
    }
    const doc = await pdfjs.getDocument({ data: await file.arrayBuffer() })
      .promise;
    const page = await doc.getPage(1);
    const v1 = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({
      scale: THUMB_PX / Math.max(v1.width, v1.height),
    });
    const c = document.createElement("canvas");
    c.width = Math.ceil(viewport.width);
    c.height = Math.ceil(viewport.height);
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, c.width, c.height);
    await page.render({ canvasContext: ctx, viewport }).promise;
    await doc.destroy();
    return canvasToBlob(c);
  } catch (e) {
    console.error("Thumbnail failed", e);
    return null;
  }
}

/** Downscale a photo to at most `max` px on its long side (JPEG). */
export async function downscalePhoto(file: File, max = 1600): Promise<Blob> {
  try {
    const bmp = await createImageBitmap(file);
    const s = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas");
    c.width = Math.round(bmp.width * s);
    c.height = Math.round(bmp.height * s);
    c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
    return (await canvasToBlob(c, 0.85)) ?? file;
  } catch {
    return file;
  }
}
