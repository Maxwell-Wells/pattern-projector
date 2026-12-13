# Pattern-piece model

This document describes the pattern-piece layer: the data model, coordinate spaces, persistence and the API that later features (seam allowances, alterations, layout, marking, labels, export, sizing, niche modes) build on.

Before this layer existed, the app moved one picture: the stitched page. It still does. Pieces are an optional layer on top of the page. With no pieces, every existing tool works exactly as before.

## Where things live

| Path                             | What                                                                                                                                                                                                       | Tested           |
| -------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| `app/_lib/pieces/model.ts`       | Types: `Piece`, `CutRequirement`, `Placement`, `ShapeSpec`, enums `Material`, `MirrorRule`, `Nap`; small helpers                                                                                           | yes              |
| `app/_lib/pieces/geometry.ts`    | Affine transforms (`Affine`), polygon area/centroid/bounds, point-in-polygon, Douglas–Peucker, pole of inaccessibility, line–polygon intersection, arcs, SVG path data                                     | yes              |
| `app/_lib/pieces/contour.ts`     | Raster masks, dilation, flood fill, hole filling, contour tracing, `detectOutline` / `detectRegion`                                                                                                        | yes              |
| `app/_lib/pieces/shapes.ts`      | Dimension-only pieces (IMP-08), unit conversion, circle-skirt waist radius                                                                                                                                 | yes              |
| `app/_lib/pieces/transform.ts`   | Piece → layout matrix, table-relative nudge/rotate/flip, grain lock, grain deviation, focus centring                                                                                                       | yes              |
| `app/_lib/pieces/cutting.ts`     | Cutting list (PRJ-04), cut tracking (TRK-01), cutting-order stepping                                                                                                                                       | yes              |
| `app/_lib/pieces/create.ts`      | Factories: raster pieces, shape pieces, duplicates, layout signature                                                                                                                                       | yes              |
| `app/_lib/pieces/decorations.ts` | Grainline extension and arrows, fold brackets, label placement and fitting                                                                                                                                 | yes              |
| `app/_lib/pieces/storage.ts`     | Versioned (de)serialisation, defensive parsing, display settings                                                                                                                                           | yes              |
| `app/_lib/pieces/reducer.ts`     | `piecesReducer` and `PiecesState`                                                                                                                                                                          | yes              |
| `app/_lib/pieces/dom-capture.ts` | Browser-only rasterising of the rendered page                                                                                                                                                              | no (needs a DOM) |
| `app/_lib/pieces/index.ts`       | Barrel export of the pure modules (geometry is exported as the `geometry` namespace)                                                                                                                       |                  |
| `app/_hooks/use-pieces.tsx`      | `PiecesProvider`, `usePieces()`, `useOptionalPieces()`                                                                                                                                                     |                  |
| `app/_components/pieces/*`       | Rendering (`pieces-layer`), pointer handling (`pieces-interaction`), page wrapper (`piece-source`), floating controls and shortcuts (`piece-menu`), side panel (`pieces-panel`), label text (`piece-text`) |                  |

## Coordinate spaces

| Space       | Unit                | Meaning                                                                                                                                                                                                                              |
| ----------- | ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| piece-local | pt (1/72 in)        | The piece's own outline, grainline and fold line. For pieces cut from a page this is the **source frame**: the stitched layout at pattern scale 1, origin at its top-left corner. For dimension-only pieces it is centred on (0, 0). |
| pattern     | pt                  | After the piece's `placement`.                                                                                                                                                                                                       |
| layout      | CSS px              | What the PDF/SVG viewer renders: pattern pt · 96/72 · patternScale. This is the line tool's "pattern space" and the input of the whole-page transform.                                                                               |
| table       | CSS px, 96 per inch | The calibrated mat. `localTransform` (from `use-transform-context`) maps layout → table.                                                                                                                                             |
| client      | screen px           | `calibrationTransform` maps table → screen (perspective).                                                                                                                                                                            |

`pieceMatrix(piece, patternScale)` maps piece-local pt to layout px:

```
pieceMatrix = scale(96/72) · translate(x·s, y·s) · rotate(rotation) · scale(sizeScale) · mirror · translate(−anchor)
```

`s` is the pattern scale. `sizeScale` is `s` for raster pieces, because they are part of the file, and `1` for dimension-only pieces. A typed measurement is never scaled (anti-feature D#1). Positions always follow `s`, so pieces keep their relative layout.

A new raster piece gets `anchor = placement = bbox centre`, `rotation = 0`, `mirrored = false`. That placement is the identity, so the piece appears exactly where it was on the page and nothing moves when it is created.

Rotation is in degrees, clockwise on screen. `mirrored` mirrors across the piece's vertical axis through the anchor. Table-relative operations (`rotatePlacement`, `flipPlacement`, `nudgePlacement`, `alignGrainPlacement`) take the whole-page transform into account, so "rotate clockwise" or "flip left/right" always mean what the user sees on the table, even when the whole page is rotated or flipped.

## The `Piece` record

```ts
interface Piece {
  id: string;
  source:
    | {
        kind: "raster";
        fileName;
        method: "lasso" | "polygon" | "autodetect";
        layoutSignature;
        clip?: Pt[];
      }
    | { kind: "shape"; shape: ShapeSpec };
  outline: Pt[]; // closed, piece-local pt
  holes?: Pt[][]; // e.g. waist of a full circle skirt
  anchor: Pt; // rotation/mirror pivot
  placement: { x; y; rotation; mirrored };
  name;
  number;
  size: string;
  cuts: CutRequirement[]; // one per material: { id, material, customMaterial?, quantity, mirrorRule, cutAt[] }
  onFold: boolean;
  foldLine: [Pt, Pt] | null;
  grainline: [Pt, Pt] | null; // [0] → [1] is the nap direction
  nap: "any" | "oneWay";
  notes: string;
  createdAt: number;
}
```

Notes:

- **Cut requirements.** There is one per material, so "cut 2 shell (pair), cut 1 interfacing" is a single piece. `cutAt[i]` is the timestamp when copy `i` was marked cut, or `null`. Copy `i` of a pair is the mirrored copy when `i` is odd (`isMirroredCopy`). Resizing keeps existing cut marks (`resizeCutAt`), and parsing never drops cut marks. If stored data has more cut copies than its quantity, the quantity is raised.
- **Materials.** Group by `materialKey(cut)`. Custom materials are grouped by name, ignoring case.
- **Grainline.** It is never invented for raster pieces (anti-feature D#24). A piece without one shows a "No grainline" warning on its label, in the list and in the controls. Dimension-only pieces get a conventional grainline (along the height of a rectangle, along a strip, 45° for bias strips, vertical through a circle). It is shown and can be changed.
- **`source.layoutSignature`** records the stitch settings and page count at creation. If they change, the clip may show the wrong part of the page. The piece then shows a warning with a "Use current layout" action, and nothing is silently re-clipped.
- **`source.clip`** is optional and lets the clip region differ from the outline. A seam-allowance branch can, for example, store the seam line as `outline` and the cut line as `clip`.

## Persistence

- **Pieces per file.** `localStorage["pieces:${fileName}"]` holds `PiecesDoc { version: 2, fileName, pieces (in cutting order), currentId, updatedAt }`. It is saved at most 250 ms after every change and flushed on `pagehide`/`beforeunload` and unmount. Save failures (quota) are shown in the panel.
- **Display settings (global).** `localStorage["pieceDisplaySettings"]` (see `PieceDisplaySettings`).
- **Parsing.** `parseDoc` is defensive: invalid pieces are dropped one by one, unknown enum values fall back to defaults, and corrupt JSON gives an empty doc rather than an exception.
- **Versioning.** To change the schema, bump `PIECES_STORAGE_VERSION` and add `MIGRATIONS[oldVersion] = raw => upgraded` in `storage.ts`. Data written by a newer version is read as far as it is understood. Version history: v1 = piece model (seam allowance, alterations and layout added optional fields without a bump); v2 = markings (`markings`, `markingsDone`, `wrongSide`), and alteration provenance moved from `derived` to `generated` (`derived` is the seam-allowance derived-piece link). Migration tests live in `storage.spec.ts`.
- **Rasters.** These are never stored. They are re-captured from the rendered page.

## Creating pieces (IMP-10)

- **Lasso / outline** (`tool = "polygon"`). Click to place points or drag freehand, then close by clicking the first point, pressing Enter, or releasing a freehand stroke. Backspace removes the last point and Escape cancels.
- **Auto-detect.** Clicking inside a piece rasterises the whole layout (≤ 10 Mpx, ≤ 2 px per layout px) and runs `detectRegion`:

  1. Find ink (luminance < 200).
  2. Dilate the ink by the gap tolerance so dashed or broken lines close.
  3. Flood-fill from the click. If the fill touches the border, the outline is open and the click is rejected.
  4. Grow back by the dilation.
  5. Absorb the cut line's ink, so the outline sits on the outer edge of the printed line and the clip keeps the whole line.
  6. Fill holes (text, grainline arrows).
  7. Trace the outer contour and simplify it with Douglas–Peucker.

  Shift+click adds an adjacent area, for example the other side of a dart. Areas that don't touch are refused. Clicking between two nested size lines returns the larger size's outline.

  Not done: reading closed paths from the PDF operator list. Many pattern PDFs draw outlines as many disjoint segments, so the raster method was chosen because it works the same for any generator and for SVG.

## Rendering

`PiecesLayer` sits inside `<Draggable>`, so the whole-page transform, magnify and zoom-out apply to pieces too.

- **Raster pieces** are a `<canvas>` holding the page region under the piece's source position. It is CSS-transformed by `pieceMatrix` and clipped with `clip-path: path(evenodd, …)`. The theme filter is applied. It is re-captured when pages re-render (`renderVersion`), when the pattern scale changes, or when the outline changes.
- **Dimension-only pieces** are vector outlines.
- **Decorations** are drawn as one SVG in layout px:
  - emphasised grainline, extended across the piece and `grainExtension` beyond it, with a halo and nap arrowheads (two for two-way, one for one-way)
  - fold line in a dash-dot pattern with "place on fold" brackets
  - large labels at the pole of inaccessibility, fitted to the free space, upright on the table by default, showing "(mirrored)" when flipped
  - hatching or ghosting for fully cut pieces
  - the selection outline
- **The grainline** is never optional (D#7).
- **The full page** is hidden (setting: hide/faint/show) once pieces exist, so moved pieces don't leave duplicates. It reappears while a creation tool is active.

## React API

Wrap the page in `<PiecesProvider>`, inside `<Transformable>`. It needs `fileName`, `patternScale`, `layoutSignature`, `gridCenter`, `unitOfMeasure`, `renderVersion` and `interactionDisabled`.

`usePieces()` returns:

- **Data:** `pieces` (cutting order), `selected`, `state` (`PiecesState`: selection, focus, `activeMaterial`, `lastDeleted`), `settings` / `setSettings`, `dispatch` (any `PiecesAction`).
- **Context:** `patternScale`, `layoutSignature`, `gridCenter`, `unitOfMeasure`, `global` (layout → table `Affine`), `sourceRef`, `renderVersion`, `lineTool` (lines published by the line tool).
- **Tools:** `tool` / `setTool`, `draft` / `setDraft`, `message` / `setMessage`.
- **Actions:** `select`, `addPiece`, `updatePiece`, `patchPiece`, `placePiece`, `removePiece` (undo via `dispatch({type:"undoRemove"})`), `addShape`, `nudge`, `rotate`, `flip`, `alignGrain`, `setFocus`, `step`, `bringToCenter`, `markCut`, `unmarkCut`.

`useOptionalPieces()` returns `null` outside the provider. Shared components such as `Draggable` and `MeasureCanvas` use it.

### Extension guidelines for later branches

- **Geometry belongs in the pure modules.** Add new geometry (offsets, slash-and-spread, nesting) to pure modules next to these, with specs. Work in piece-local pt and convert with `pieceMatrix`.
- **Extend `Piece`, don't fork it.** Add optional fields (for example `seamAllowance?`, `notches?`, `layouts?`) and handle defaults in `sanitizePiece`. Bump the storage version only when old data needs transforming.
- **Use the reducer.** Use `updatePiece` / `dispatch` so changes are saved and undoable.
- **Never move the projection without a user action.** `bringToCenter` and focus stepping only run on a press.
- **Cutting order is array order.** Use `piecesInOrder` / `stepPiece` with a material key to filter.

## Seam allowances, derived pieces and truing (extension)

Pure modules (all with specs):

| Path                        | What                                                                                                                                                                                                                                  |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `app/_lib/pieces/offset.ts` | Corner detection on traced outlines, per-edge offsets with corner styles (`auto` mitre with limit, `blunt`, `squareA/B` extended and squared, `foldA/B` hem fold-back), loop/spike removal, dart caps, polygon split and clip helpers |
| `app/_lib/pieces/seam.ts`   | `SeamSpec` (corners as points, per-edge kind/allowance/existing allowance/adjust/corner), project defaults, `seamGeometry` (seam line and cut line), DISP-04 line styles                                                              |
| `app/_lib/pieces/derive.ts` | Derived pieces (lining, facing, interfacing, canvas, chest piece, patch pocket, pocket bag), source signature and staleness, design marks (roll line, pad stitching, placement marks)                                                 |
| `app/_lib/pieces/truing.ts` | Aligning two pieces at a shared seam, kink angle, smoothing                                                                                                                                                                           |

- **Non-destructive.** `piece.outline` is never changed. The seam line is the outline plus truing offsets (`seam.vertexOffsets`), shifted per edge by `adjust − existing`; the cut line adds the allowance. Typed lengths are true lengths, so for pieces that scale with the pattern they are divided by the size scale.
- **New optional `Piece` fields.** `seam?: SeamSpec`, `derived?: { sourceId, kind, params, sourceSig }`, `designMarks?: DesignMark[]`, and the source kind `{ kind: "vector", origin }` for derived pieces (true pt, not scaled with the pattern). Old data loads unchanged.
- **Derived pieces** keep the source id and a signature of the source's outline, seam spec and scale. When it changes, the piece is labelled "Source changed" until it is updated (re-derived with the same parameters) or the change is accepted.
- **Storage.** `localStorage["seamDefaults:${fileName}"]` holds the project allowances; `localStorage["seamDisplaySettings"]` holds the cut/seam line display (global).
- **React.** `SeamProvider` (inside `PiecesProvider`) gives `useSeams()`: display settings, defaults, cached geometry per piece, edge selection and the seam tools.

## Shortcuts (projection mode)

All shortcuts are listed in `app/_lib/shortcuts.ts` and documented in [shortcuts.md](shortcuts.md). For pieces:

| Key                        | Action                                                                         |
| -------------------------- | ------------------------------------------------------------------------------ |
| Shift+F                    | Focus mode on/off                                                              |
| Page Down / N, Page Up / P | Next / previous piece in cutting order (a clicker or pedal does the same)      |
| X or B / U                 | Mark the next copy of the selected piece as cut / undo the last cut mark       |
| [ / ]                      | Rotate the selected piece counter-clockwise / clockwise (180° with grain lock) |
| Shift+H / Shift+V          | Flip the selected piece horizontally / vertically                              |
| A                          | Align the selected piece's grain to the table axis                             |
| Arrow keys                 | Nudge the selected piece (Shift = ×10). With no selection they move the page.  |
| Escape                     | Cancel tool, then leave focus mode, then deselect                              |

Page Up/Down, B, U and the arrows are table-control bindings (remappable); they act on pieces when there are pieces. Shortcuts are ignored while typing in a text field.

## Known limits

- No PDF-operator-based outline detection (see above).
- Pieces spanning two pages work when the pages are stitched, because detection runs on the stitched layout. There is no separate joining tool.
- Zoom-out (Z) frames the page layout, not pieces moved far outside it.
- Dart caps need the outline to cross the dart opening. Auto-detect cuts the dart out of the outline, so the dart tool reports such darts as not feasible.
- Allowances are added to the outer outline only, not to holes.
- Design marks (pocket placement, roll line) are not rescaled if the pattern scale changes later.
- Bias strips are a single strip. Total-length and join calculation is left to a later branch.

## Alterations, marks and derived pieces

`Piece.alteration` holds `{base, ops, cursor, links}`: `base` is the untouched original snapshot, `ops` the ordered alterations and `cursor` how many are applied. The piece's own `outline`, `marks`, `grainline` and `foldLine` always hold the current result; undo/redo move the cursor and replay from `base`. `Piece.marks` (notch, point, line, dart, gap, gather) travel with the geometry, `reviewFlags` record related pieces needing review, and `derived` marks graded, blended or proportional-approximation pieces. Pure geometry lives in `app/_lib/pieces/alter/`. Raster pieces that are altered or derived render as vector outlines. localStorage keys: `alterationRecipes`, `measurementProfiles`, `sizeCharts` (global) and `seamPairs:`, `muslin:`, `gradeRules:` (per file).

## Niche modes

`app/_lib/niche/` (pure, tested) and `app/_hooks/use-niche.tsx` (`useNiche()`, inside `PiecesNicheProvider`) build on pieces. `Piece.niche?` holds optional per-piece data (performer, period note, L/R side, bevels, fussy-cut crosshair, hidden, stitch, `cutAgainCount`: how often a costume piece was reset to be cut again after an alteration; the legacy key `recuts` is read as a fallback). Physical things on the table (fabric outline, zones, flaws, arrows) are stored per file in `niche:${fileName}` in table px and drawn through the inverse of the whole-page transform; mode settings are global in `nicheModeSettings`.
