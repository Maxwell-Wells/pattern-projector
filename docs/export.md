# Export (AFT-05)

Code: `app/_lib/export/` (pure, tested) and `app/_components/menus/export-panel.tsx`.

- `scene.ts` turns `usePieces().pieces` into one `ExportModel` in pt (y down): piece geometry as currently arranged (`pieceMatrix` x 0.75), grainline, fold, label, optional `piece.markings` (notch/point/line/text, if a later feature adds them), test squares and credit lines. Every writer consumes it.
- `pdf.ts`: true-scale page and tiled PDF. Raster pieces from a PDF source embed the source pages as form XObjects (same code as `pdfstitcher.ts`), each clipped to the piece outline with an even-odd clip path. Other sources use a captured PNG per piece (`browser.ts`).
- `tiling.ts`: tile grid, labels, overlap, registration points. `svg.ts`, `dxf.ts`: text writers. `copyright.ts` + `browser.ts#detectCopyright`: copyright text of the source page.
- The footer always names the source file and keeps detected copyright text (D#26). A pattern scale other than 100% is stated in the footer (D#1).
- Not included on purpose: sharing, publishing or bundling features. SVG, DXF and PNG carry piece outlines only, not the raster pattern lines.
- localStorage: `exportOptions:${fileName}`.
