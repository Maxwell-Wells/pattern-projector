# Gap Analysis: Expert Wish List vs. Pattern Projector Codebase

This compares the expert wish list in [`02-expert-response.md`](./02-expert-response.md) with what the app in this repository actually does. The code was read as of branch `claude/intelligent-rubin-0kyh7z`, which matches v1.3.0 in `CHANGELOG.md`.

**Status key**
- **Have**: the feature exists and broadly meets the wish.
- **Partial**: some of it exists, or a workaround exists.
- **Missing**: no support.

---

## 1. Summary

Pattern Projector today is a **precise, trustworthy "PDF-on-the-table" viewer**. Its core is solid:
- 4-corner perspective calibration
- PDF and SVG import with layers
- Tiled-page stitching and export
- Inversion and line weight
- Flip and rotate
- A clever line tool for grain alignment, unfolding, lengthening and stepping between pieces

It treats the pattern as **one picture**, not as **a set of pattern pieces**. That one design choice explains almost every gap. The expert's wish list assumes the software knows what a *piece* is: its name, grainline, cut quantity, material, and whether it has been cut. Most "Missing" rows below depend on that model.

| Status | Count | Share |
|---|---|---|
| Have | 6 | 5% |
| Partial | 38 | 31% |
| Missing | 77 | 64% |
| **Total** | **121** | |

For the expert's **Top 15**, 0 are fully met, 7 are partial and 8 are missing (see §4).

What the app does well is what the expert ranks highest in *spirit*: true scale, no silent rescaling, offline use, and visibility on fabric. The biggest gaps cluster in four areas:
1. **Calibration verification and accuracy reporting.** It has 4-point calibration only, with no residual error, no test-square tool and no saved profiles.
2. **The piece model.** There is no piece separation, cut tracking, cut quantities or labels.
3. **At-the-table control.** Everything is keyboard, mouse or touch on the computer, and there is no lock mode.
4. **Layout and fabric.** Nothing virtual exists. You position the PDF directly on the fabric.

---

## 2. What the code currently does (inventory)

| Area | Feature | Where |
|---|---|---|
| Calibration | 4-corner drag of a W×H grid, giving a perspective transform (homography) | `app/_lib/geometry.ts` (`getPerspectiveTransform`), `app/_components/canvases/calibration-canvas.tsx` |
| Calibration | Arrow-key and on-screen movement pad to nudge corners and edges; "highlight all corners" | `movement-pad.tsx`, `use-prog-arrow-key-points.ts` |
| Calibration | Inches or cm; width and height inputs; saved in localStorage | `app/_lib/unit.ts`, `calibrate/page.tsx` |
| Calibration | Validity check: rejects concave or invalid grids | `geometry.ts` (`checkIsConcave`), `Header.invalidCalibration` |
| Calibration | Display-change detection (window size, position, devicePixelRatio, fullscreen) with a warning modal | `app/_lib/calibration-context.ts`, `header.tsx` |
| Calibration | Troubleshooting guide covering off-by-one sizes, curved lines and swapped W/H | `troubleshooting-button.tsx` |
| Import | PDF via pdf.js, with optional-content (layer) toggling remembered per file | `pdf-viewer.tsx`, `use-layers.ts`, `layer-menu.tsx` |
| Import | SVG with layers, plus a DPI prompt when the file has no physical size | `svg-viewer.tsx`, `svg-dpi-modal.tsx`, `svg-size.ts` |
| Import | Tile stitching: rows or columns, page range with 0 for blank pages, horizontal and vertical overlap | `stitch-menu.tsx`, `stitchSettingsReducer.ts` |
| Export | Export a PDF with stitched pages and only the selected layers | `app/_lib/pdfstitcher.ts`, `save-button.tsx` |
| Display | Themes: black lines, white-on-black, green-on-black | `display-settings.ts` |
| Display | Line weight: thicken lines 0–7 px by morphological erosion | `app/_lib/erode.ts` |
| Display | Overlays: grid, border, Letter/A4 paper sheet, flip (centre) lines, "wrong side" dots | `overlay-canvas.tsx`, `drawing.ts` |
| Display | Magnify (M) and zoom-out overview (Z), with an on-projection status text | `overlay-canvas.tsx` |
| Display | Scale menu: an explicit multiplier, with a "×scale" label shown on the projection when it isn't 1 | `scale-menu.tsx`, `drawing.ts:156` |
| Positioning | Drag to move; rotate 90° (R); flip H and V (H, V); flip across centre; centre and reset (C) | `header.tsx`, `use-transform-context.tsx` |
| Positioning | Per-file transform saved, so position is restored when the file is reopened | `use-transform-context.tsx:123` |
| Line tool (L) | Draw a line, then read its length on the projection (in/cm), with a Shift constraint | `measure-canvas.tsx` |
| Line tool | **Align to centre**: rotates so the line (a grainline) is horizontal and centred | `geometry.ts` (`rotateToHorizontal`) |
| Line tool | **Previous/next line to centre**: steps between pieces | `measure-canvas.tsx` |
| Line tool | **Flip along line**: unfolds "cut on fold" pieces | `geometry.ts` (`flipAlong`) |
| Line tool | **Move by line length**: lengthens or shortens while cutting | `measure-canvas.tsx` |
| Platform | PWA with a service-worker precache, so it works offline; installable; "Open with" for PDFs | `app/sw.ts`, `manifest.js`, `install-button.tsx` |
| Platform | i18n through Weblate, with many languages | `messages/`, `i18n.ts` |
| Platform | Auto-hiding translucent menus | `header.tsx` |

Notable limits seen in the code:
- Line-tool lines are only held in React state (`measure-canvas.tsx:63`). They are **lost on reload**, and they are the app's only cut-tracking mechanism.
- A single calibration is stored, with no named profiles.
- Line weight is global: cut, seam and marking lines can't be styled differently.
- There is no undo for moves and transforms. Only "Centre and Reset" exists.
- Google Analytics loads on every page (`app/[locale]/layout.tsx:72`).

---

## 3. Feature-by-feature comparison

### B1. Project setup and pattern intake
| ID | Feature | Status | Notes |
|---|---|---|---|
| PRJ-01 | Project container | Partial | State is keyed per file name in localStorage: layers, stitch settings, line weight, transform, SVG DPI. There is no project grouping multiple files, sizes or notes. |
| PRJ-02 | Yardage estimator | Missing | |
| PRJ-03 | Stash fit check | Missing | |
| PRJ-04 | Cutting list / piece inventory | Missing | No piece model. |
| PRJ-05 | Pattern library with versions | Missing | Files are opened from disk each time. |

### B2. Measurements and sizing
| ID | Feature | Status | Notes |
|---|---|---|---|
| SIZE-01 | Single-size isolation | Partial | Works only if the designer put sizes on PDF or SVG layers, through the layer menu. There is no highlight or ghosting of other sizes. |
| SIZE-02 | Size blending | Missing | |
| SIZE-03 | Measurement profiles | Missing | |
| SIZE-04 | Size recommendation with ease | Missing | |
| SIZE-05 | Flat pattern measuring | Partial | The line tool measures straight lines only. There are no curves, seam-allowance deduction or fold doubling. |

### B3. Import and file preparation
| ID | Feature | Status | Notes |
|---|---|---|---|
| IMP-01 | PDF import with layer control | **Have** | Layers are remembered per file. SVG layers are also supported. |
| IMP-02 | Tiled page assembly | Partial | Manual rows or columns, overlap and page range, plus export. There is no registration-mark detection and no per-page misalignment fix. |
| IMP-03 | Line-by-style isolation | Missing | |
| IMP-04 | CAD formats (DXF-AAMA, HPGL) | Partial | SVG only, with a DPI prompt. There is no DXF, AAMA or PLT. |
| IMP-05 | Scale check on import | Partial | There is a DPI prompt for SVG, and the line tool can measure a test square by hand. There is no automatic test-square detection or report. |
| IMP-06 | Digitize from photo | Missing | |
| IMP-07 | Line tracing / cleanup | Missing | |
| IMP-08 | Dimension-only pieces | Missing | |
| IMP-09 | Piece metadata editor | Missing | |
| IMP-10 | Piece separation | Missing | The whole page moves as one image. |
| IMP-11 | Instruction attachment | Missing | Users skip instruction pages through the page range. |

### B4. Pattern editing
| ID | Feature | Status | Notes |
|---|---|---|---|
| EDIT-01 | Seam allowance manager | Missing | |
| EDIT-02 | Standard alterations | Partial | "Move by line length" does lengthen and shorten during cutting. Nothing else. |
| EDIT-03 | Slash-and-spread / darts | Missing | |
| EDIT-04 | Adjustment recipes | Missing | |
| EDIT-05 | Muslin feedback | Missing | |
| EDIT-06 | Seam walking | Missing | |
| EDIT-07 | Derived lining, facing, interfacing | Missing | |
| EDIT-08 | Design changes | Missing | |
| EDIT-09 | Grading | Missing | The scale menu is correctly labelled "Scale", not grading. |
| EDIT-10 | Curve truing | Missing | |
| EDIT-11 | Undo / non-destructive | Partial | The original file is never modified, and export creates a new file. There is no undo for transforms or lines. |

### B5. Fabric
| ID | Feature | Status | Notes |
|---|---|---|---|
| FAB-01 | Fabric profile | Missing | |
| FAB-02 | Flaw mapping | Missing | |
| FAB-03 | Fabric outline capture | Missing | |
| FAB-04 | Off-grain handling | Missing | |
| FAB-05 | Shrinkage compensation | Missing | A uniform scale multiplier exists, but not a separate one for length and width. |

### B6. Calibration
| ID | Feature | Status | Notes |
|---|---|---|---|
| CAL-01 | Guided calibration wizard | Partial | Home-page steps, a video and a troubleshooting modal. It is not an in-flow wizard with checks. |
| CAL-02 | Multi-point warp | Partial | 4-point homography only, so it can't correct lens distortion or a non-flat table. The troubleshooting guide tells users to shim the mat instead. No residual error is reported. |
| CAL-03 | Camera-assisted | Missing | |
| CAL-04 | Verification overlay | Partial | Grid, border and Letter/A4 paper overlays, plus the line tool for measuring. There is no movable test square, long ruler or diagonals. |
| CAL-05 | Drift detection | Partial | Users can re-check visually with the grid overlay and nudge with the movement pad. There is no detection or quick 2-point re-register. |
| CAL-06 | Saved calibration profiles | Missing | One calibration in localStorage. |
| CAL-07 | Thickness compensation | Missing | |
| CAL-08 | Reference lines | Partial | The grid and centre flip lines exist. There is no configurable selvage or fold guide. |
| CAL-09 | Multi-projector | Missing | |
| CAL-10 | Display integrity checks | Partial | Detects window size, position, DPR and fullscreen changes. It can't detect OS scaling as such, or mirror vs. extend. "Save window size and continue" lets users bypass it. |

### B7. Display
| ID | Feature | Status | Notes |
|---|---|---|---|
| DISP-01 | Line colour, width, style | Partial | 3 colour themes and a global weight of 0–7 px. No per-line-type style. |
| DISP-02 | Dark-field mode | **Have** | White-on-black and green-on-black. |
| DISP-03 | Fabric-adaptive contrast / halo | Missing | |
| DISP-04 | Cut vs. seam line | Missing | Only possible if the designer split them into layers. |
| DISP-05 | Large on-fabric labels | Missing | |
| DISP-06 | Grainline / fold emphasis | Partial | The line tool can be drawn on the grainline, and flip lines exist. There is no extended or emphasised grainline. |
| DISP-07 | Focus mode, one piece at a time | Partial | Line-tool previous/next steps between pieces; magnify is available. Nothing dims the other pieces. |
| DISP-08 | Shadow mitigation | Missing | |
| DISP-09 | Brightness / low-light | Missing | |
| DISP-10 | Clear marking symbols | Missing | |

### B8. Layout planning
| ID | Feature | Status | Notes |
|---|---|---|---|
| LAY-01 | Virtual fabric layout | Missing | |
| LAY-02 | Cut quantity / mirroring | Partial | Manual flips plus "flip along line" for unfolding fold pieces. No cut-quantity logic. |
| LAY-03 | Nap enforcement | Missing | |
| LAY-04 | Auto-nesting | Missing | |
| LAY-05 | Plaid / stripe matching | Missing | |
| LAY-06 | Motif placement | Partial | Users can drag the projection over the fabric to centre a motif. This works implicitly, because the projection *is* the live view. |
| LAY-07 | Border prints | Missing | |
| LAY-08 | Multi-material layouts | Missing | |
| LAY-09 | Sectioned layouts | Missing | Users drag the PDF manually after moving fabric. |
| LAY-10 | Pattern's cutting diagram | Missing | |
| LAY-11 | Production markers | Missing | |
| LAY-12 | Bias / quilting helpers | Missing | Rotation is free through the line tool, but there are no 45° helpers. |
| LAY-13 | Layout pre-flight | Missing | |

### B9. Positioning on fabric
| ID | Feature | Status | Notes |
|---|---|---|---|
| POS-01 | Live piece adjustment at the table | Partial | Drag, rotate 90°, flip and line-based rotation all exist. They need the computer, and they move the whole page, not a single piece. |
| POS-02 | Grain-to-selvage aid | Partial | "Align to centre" makes a drawn grainline horizontal, parallel to the mat. This assumes the selvage is aligned to the mat. |
| POS-03 | Fabric edge registration | Missing | |
| POS-04 | Measure on the table | **Have** | The line tool shows distances on the projection. |
| POS-05 | Re-registration after moving fabric | Missing | |
| POS-06 | Camera tracking | Missing | |
| POS-07 | Overview minimap | Partial | Zoom-out (Z) shows the whole pattern, but it replaces the cutting view. |
| POS-08 | Lock mode | Missing | A stray drag moves the pattern. |

### B10. Controls
| ID | Feature | Status | Notes |
|---|---|---|---|
| CTRL-01 | Remote / shortcuts | Partial | Shortcuts H, V, C, R, L, M and Z, plus arrows during calibration. There are no shortcuts for previous/next piece, so presenter clickers (PageUp, PageDown, arrows) do nothing useful. |
| CTRL-02 | Foot pedal | Missing | Pedals that emit keystrokes could map to the shortcuts above. |
| CTRL-03 | Voice | Missing | |
| CTRL-04 | Phone companion controller | Missing | |
| CTRL-05 | Projected buttons | Missing | |
| CTRL-06 | Distance-readable status bar | Missing | There is only small overlay text such as "×scale" and "click pattern to zoom in". |

### B11. Marking
| ID | Feature | Status | Notes |
|---|---|---|---|
| MARK-01 | Marking mode | Missing | |
| MARK-02 | Flip for wrong-side marking | Partial | H/V flip plus the "wrong side" dot overlay that shows when the pattern is mirrored. |
| MARK-03 | Marking checklist | Missing | |
| MARK-04 | Marking guidance | Missing | |
| MARK-05 | Notch styles | Missing | |
| MARK-06 | Placement lines | Partial | Placement lines are projected if they're in the PDF. They can't be isolated. |

### B12. Tracking
| ID | Feature | Status | Notes |
|---|---|---|---|
| TRK-01 | Cut tracking | Partial | The documented workaround is to draw a line per piece and delete it once cut. Lines aren't persisted, so a reload loses progress. |
| TRK-02 | Printable labels | Missing | |
| TRK-03 | Projected label text | Missing | |
| TRK-04 | Bundling / sewing order | Missing | |
| TRK-05 | Session summary | Missing | |

### B13. Handoff and after the project
| ID | Feature | Status | Notes |
|---|---|---|---|
| AFT-01 | Notes | Missing | |
| AFT-02 | Saved layouts | Partial | The last position per file is restored. There are no named layouts per fabric width. |
| AFT-03 | Single-piece re-cut | Partial | Reopen the file and drag the piece into place. Fast, but whole-page. |
| AFT-04 | Block-fuse re-cut | Partial | Same as AFT-03. |
| AFT-05 | Export | Partial | Exports a stitched PDF with selected layers. There is no SVG, DXF or layout export. |
| AFT-06 | Instruction viewer | Missing | |

### B14. Accessibility
| ID | Feature | Status | Notes |
|---|---|---|---|
| ACC-01 | Colour-blind-safe cues | Partial | Few meanings depend on colour today. There is no palette choice beyond the 3 themes. |
| ACC-02 | Low-vision support | Partial | Line weight and high-contrast themes. There are no large labels, audio or magnifier on a second device. |
| ACC-03 | Seated / limited reach | Missing | |
| ACC-04 | Screen reader / keyboard UI | Partial | Shortcuts and tooltips exist. A full a11y audit hasn't been done. |
| ACC-05 | Fatigue-aware | Partial | No animations, and state is restored per file. Routine actions still need walking to the computer. |

### B15. Guidance
| ID | Feature | Status | Notes |
|---|---|---|---|
| LRN-01 | Beginner guided mode | Partial | Home-page instructions and a video playlist. Not in-flow. |
| LRN-02 | Contextual warnings | Partial | Calibration warnings for an invalid grid and a window change. Nothing for cutting mistakes. |
| LRN-03 | Glossary | Missing | |
| LRN-04 | Teaching mode | Missing | |
| LRN-05 | Units and conventions | Partial | in/cm. Decimals only, no fractions such as 5/8". Strong i18n. |

### B16. Niche modes
| ID | Feature | Status | Notes |
|---|---|---|---|
| NICHE-01 | Leather | Missing | |
| NICHE-02 | Quilting | Missing | |
| NICHE-03 | Cosplay / foam | Missing | |
| NICHE-04 | Costume shop | Missing | |
| NICHE-05 | Tailoring canvases | Missing | |
| NICHE-06 | Zero-waste | Missing | |

### B17. Trust
| ID | Feature | Status | Notes |
|---|---|---|---|
| TRUST-01 | Always-visible scale / calibration status | Partial | "×scale" shows whenever scale ≠ 1. There is no calibration-verified indicator. |
| TRUST-02 | Offline-first, local | **Have** | PWA precache, and all state is in localStorage. Note: Google Analytics is loaded. |
| TRUST-03 | Robust performance / crash recovery | **Have** | The canvas is GPU-transformed with a CSS `matrix3d`, and per-file state is restored. Line-tool lines are the exception and are lost. |
| TRUST-04 | Copyright respect | **Have** | Files stay local, and export is a personal stitched copy. |

---

## 4. Top 15 scorecard

| # | Expert Top-15 feature | Status | Gap in one line |
|---|---|---|---|
| 1 | Multi-point warp calibration with residual report (CAL-02) | Partial | 4 points only; no error numbers. |
| 2 | Verification overlay with test square and ruler (CAL-04) | Partial | Grid and paper overlays exist; add a movable square, long ruler and diagonals. |
| 3 | Single-size isolation (SIZE-01) | Partial | Only through designer-provided layers. |
| 4 | Cut quantity and mirroring (LAY-02) | Partial | Manual flip and unfold only. |
| 5 | Drift detection and quick re-register (CAL-05) | Partial | Visual check only. |
| 6 | Dark field, line colour, width, halo (DISP-01/02/03) | Partial | Dark field and width exist; no halo, no per-line-type style. |
| 7 | Remote / clicker control (CTRL-01) | Partial | Keyboard shortcuts exist, but not for the actions needed at the table. |
| 8 | Sectioned layouts and re-registration (LAY-09, POS-05) | Missing | |
| 9 | Seam allowance manager (EDIT-01) | Missing | |
| 10 | Virtual layout with nap and grain (LAY-01, LAY-03) | Missing | |
| 11 | Layout pre-flight (LAY-13) | Missing | |
| 12 | Cut tracking (TRK-01) | Missing* | *Only the non-persistent line-tool workaround. |
| 13 | Multi-material layouts (LAY-08, PRJ-04) | Missing | |
| 14 | Large labels and grainline emphasis (DISP-05/06) | Missing | |
| 15 | Scale check on import and display integrity (IMP-05, CAL-10) | Missing* | *CAL-10 is partially present, but IMP-05 isn't. |

---

## 5. Anti-features check (expert section D)

| # | Anti-feature | Verdict | Evidence |
|---|---|---|---|
| 1 | Never rescale silently | ✅ Complies | Scale is explicit; "×N scale" is shown on the projection; magnify and zoom show status text. |
| 2 | Never present unverified calibration as trusted | ⚠️ Partly | Display changes are detected, but there's no "verified this session" concept. |
| 3 | Never claim accuracy you don't have | ⚠️ Partly | Nothing claims a precision, but nothing is measured either. |
| 4 | Never be accurate only in the centre | ⚠️ Risk | A 4-point homography can't correct lens or table curvature. The docs acknowledge this ("a slight curve is ok"). |
| 5 | Never let display changes silently invalidate calibration | ✅ Mostly | `calibration-context.ts` warns, but "Save window size and continue" can override it. |
| 6 | Never call scaling "grading" | ✅ Complies | Labelled "Scale Pattern". |
| 7 | Never hide the grainline | ✅ N/A | Renders the PDF as-is. |
| 8 | Never modify the original destructively | ✅ Complies | |
| 16 | Never move the projection while cutting | ✅ Mostly | Only moves on user action. No lock mode, so an accidental drag moves it. |
| 17 | Never require the laptop for routine actions | ❌ Violates | Next piece, flip and re-centre all need the computer's keyboard, mouse or touch. |
| 18 | No pop-ups on the projector output | ✅ Mostly | The only modals are calibration warnings. The "mail" item is a button, not a pop-up. |
| 19 | Never rely on colour alone | ✅ Complies | |
| 20 | No flashing / animation | ✅ Complies | |
| 21 | Never require online access | ✅ Complies | PWA offline. |
| 25 | Never upload data without consent | ⚠️ Review | Google Analytics loads without a visible consent step. No patterns or measurements are uploaded. |
| 27 | Never lose work | ⚠️ Partly | Per-file state is persisted. **Line-tool lines, used as cut tracking, are lost on reload.** |

Rules 9–15, 22–24 and 26 concern features that don't exist yet (piece editing, auto-layout, warnings) and should guide them when built.

---

## 6. Recommendations

These are ordered by value relative to effort, and they fit the current architecture: a single page image, a homography and localStorage.

### Quick wins (days, no new data model)
1. **Persist line-tool lines per file.** Store them next to `localTransform:${fileName}`. This fixes the only cut-tracking mechanism and an anti-feature #27 violation.
2. **Clicker and pedal shortcuts.** Map PageDown/PageUp and arrow keys, outside calibration, to the line tool's next/previous line. Add a "delete current line" key, which means "mark as cut". This gives remote and foot-pedal support for free (CTRL-01 and CTRL-02).
3. **Lock mode.** Add a toggle that ignores drag and touch on the pattern layer (POS-08).
4. **Verification overlay.** Add a movable 10 cm or 4" test square with crosshairs, plus a full-width ruler with ticks. Make it draggable anywhere, especially to the corners (CAL-04).
5. **Halo line style.** Add a dark outline behind bright lines on busy prints (DISP-03, light version). This can reuse the erode/dilate filter pipeline in `erode.ts`.
6. **Fractional inches** in measurement display (LRN-05).
7. **"Calibration verified" indicator** that is reset when the calibration context changes (TRUST-01, anti-feature #2).

### Medium (weeks)
8. **Multi-point calibration.** Use a 3×3 or 4×4 grid with piecewise homography or a thin-plate spline, and show residual error at each point (CAL-02). This is the expert's #1 item.
9. **Saved calibration profiles.** Store named setups (CAL-06).
10. **2-point re-registration.** Tap two reference marks before and after moving the fabric, then solve the translation and rotation (POS-05). This gives a small-table section workflow (LAY-09 lite) without a layout engine. The existing `align(line, to)` in `geometry.ts` does most of the math.
11. **Size highlighting from non-layered PDFs** by stroke colour or dash (IMP-03, SIZE-01). This needs inspecting pdf.js operator lists.
12. **Phone companion controller** over WebRTC or a local relay (CTRL-04).

### Strategic (new architecture)
13. **A piece model.** Use lasso or closed-outline detection to split pages into pieces (IMP-10). Give each piece metadata: name, grainline, cut quantity, material (IMP-09). This unlocks cut tracking, labels, focus mode, cut quantity and mirroring, multi-material layouts, and eventually seam allowances and virtual layout. Most of the expert's Top 15 depend on it.
14. **Camera-assisted calibration and tracking** (CAL-03, POS-06) as a later, optional layer.

The README notes that the maintainer is rewriting Pattern Projector in a private repository with wishlist features. If that rewrite is under way, items 13–14 should go into it rather than this codebase, and the quick wins above are good candidates for the stable branch.
