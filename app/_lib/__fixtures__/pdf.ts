/**
 * Test helpers: build small PDFs with @cantoo/pdf-lib and open them with the
 * Node build of pdf.js. Only imported by *.spec.ts files.
 */
import { PDFDocument, PDFPage } from "@cantoo/pdf-lib";

export async function makePdf(
  draw: (page: PDFPage, doc: PDFDocument) => void | Promise<void>,
  size: [number, number] = [612, 792],
): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const page = doc.addPage(size);
  await draw(page, doc);
  return doc.save();
}

export async function openPdfPage(bytes: Uint8Array, pageNumber = 1) {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const pdfjs = require("pdfjs-dist/legacy/build/pdf.js");
  pdfjs.GlobalWorkerOptions.workerSrc = require.resolve(
    "pdfjs-dist/legacy/build/pdf.worker.js",
  );
  const pdf = await pdfjs.getDocument({
    data: bytes,
    isEvalSupported: false,
    disableFontFace: true,
    verbosity: 0,
  }).promise;
  return pdf.getPage(pageNumber);
}
