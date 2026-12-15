# Integration notes (claude/integration)

These notes cover how 28 feature branches were merged into one branch. Each branch was merged with `git merge --no-ff`, in the order requested. Branches 17–23 are based on piece-model and were merged after it. Nothing was reordered.

## Merge order

1. remove-google-analytics
2. remove-external-embeds
3. feat-persist-lines-undo
4. feat-display-styles
5. feat-measure-tools
6. feat-calibration-verification
7. feat-multipoint-calibration
8. feat-calibration-profiles
9. feat-table-controls
10. feat-fabric-registration
11. feat-size-isolation
12. feat-tile-assembly
13. feat-accessibility
14. feat-guidance
15. feat-cad-import
16. feat-piece-model
17. feat-seam-allowance
18. feat-alterations
19. feat-layout
20. feat-marking
21. feat-projects-tracking
22. feat-export
23. feat-niche-modes
24. feat-companion-controller
25. feat-voice-commands
26. feat-camera-calibration
27. feat-photo-digitize
28. feat-multi-projector

After the merges, one commit adds the shortcut registry and resolves the key collisions.

## General approach

- **messages/en.json** is a 3-way deep merge of all keys (no true key conflicts came up). **CHANGELOG.md** `[Unreleased]` is the union of each merged branch's own entries, grouped as Added / Changed / Fixed / Removed.
- **`app/[locale]/calibrate/page.tsx`** was rebuilt for every conflicting merge: start from the integration version, apply the branch's own changes against its base, then run prettier. This kept every earlier feature's state, effects and providers.
- **Provider nesting (outside → in).** `TileAssemblyProvider` → `Transformable workspace` → `RemoteHostProvider` → `FabricProvider` → `PiecesNicheProvider`, which wraps `PiecesProvider` and `NicheProvider`, which wrap `SeamProvider` and `MarkingProvider` → `LayoutProvider` → `ProjectProvider` → canvases and menus. `VoiceControl` sits inside `RemoteHostProvider`. The multi-projector overlays sit after `TileAssemblyProvider`.
- **One fix kept for each shared bug.**
  - The `localTransform:${fileName}` bug is fixed by the persist-lines-undo workspace. Per-file transforms are stored and restored by `useWorkspace`; the other branches' local-storage copies were dropped.
  - The geometry 3×3→4×4 test fix comes from multipoint-calibration and passes.

## Notable conflict resolutions

- **measure-tools.** `MeasureCanvas` takes `file` again for its per-file `measureTools:${file}` key.
- **multipoint.**
  - Measure points, reference lines and bias guides go through the warp (`matToClient`/`clientToMat`).
  - The thickness correction is folded into `calibrationTransform`.
- **calibration-profiles.** Profiles sanitise and keep the display `style` (`sanitizeDisplayStyle`).
- **table-controls.**
  - Cut lines are a per-file stack in `MeasureCanvas`.
  - Arrow nudges moved from `Draggable` to the table controls.
  - `LineActions` is the one line-action interface. The companion remote and voice commands reuse it instead of their own copies (`LineControls`, `LineToolActions`). Their "cut" is the table controls' mark-cut, which can be undone with U.
- **tile-assembly.**
  - Added `locateTileInLayout` (with tests).
  - Page sizes are now in points, so `autoCenter` gets `width * PDF_TO_CSS_UNITS`.
- **accessibility.**
  - Every "centre" action uses `workingCenter` (the reach-zone centre): header, table controls, voice, remote, pieces, Draggable and PdfViewer.
  - The side menu is a data-driven rail in visual order. It now also holds the layout, project, export and modes entries.
- **guidance.** `calibrationVerified` is true for a fingerprint match or a "verified" status.
- **cad-import.** `openFile(file, {recovered, fromCad})` is the single entry point for opening files. It is used by the picker, launchQueue, crash recovery, CAD, projects, the digitize handoff and the multi-projector sync. An `openAnyFile` wrapper handles CAD files.
- **projects-tracking.**
  - `?project=` and `?digitized` skip crash recovery.
  - Choosing a file by hand leaves the project.
  - Re-cut filtering runs before the marking-mode view.
- **export.** Kept tile-assembly's `pdfstitcher` refactor and exported the helpers export needs.
- **niche-modes.**
  - `PiecesNicheProvider` replaces `PiecesProvider`.
  - `NicheLayer` is drawn with `PiecesLayer`, except while a fabric layout is projected.
- **companion-controller.**
  - `useProjectionActions` takes an optional centre and uses the workspace's `resetAndRecenter`.
  - `RemoteTheme` accepts `Custom`.
  - Remote commands that move the pattern are refused in lock mode, with a new `locked` ack reason (tested).
- **voice-commands.** Voice uses the shared projection actions and line actions. Moving commands are refused in lock mode (`blockedWhileLocked`, tested).
- **camera-calibration.** The fabric-sample line-colour filter is applied inside the display-style-aware `filter()`, for the Dark theme only, as on the branch.
- **multi-projector.**
  - `effCalibration` / `effPerspective` add the window's table offset. They feed every projection-side consumer inside `Transformable` (measure, pieces, layout, fabric, overlay, table controls). When tiling is off they equal `calibrationTransform`.
  - The table offset is folded into `workingCenter`.
  - Every read and write of `calibrationContext` uses `calibrationContextKey()`, including `calibration-context.ts` and `use-calibration-tools.ts`.
  - Points load once the window scope is known.
  - M/Z (header and table controls) do nothing while tiling.

## Piece storage schema

There is one schema with one version: `PIECES_STORAGE_VERSION = 2`.

- **v1** is the piece model. seam-allowance, alterations, layout, projects-tracking and niche-modes only add optional fields, which are sanitised in `optionalExtensions` / `sanitizePiece` and left out when empty, so v1 data round-trips. The optional fields are `seam`, `derived`, `designMarks`, `marks`, `alteration`, `reviewFlags`, `generated`, `recutOf` and `niche`.
- **v2** comes from marking. It adds `markings`, `markingsDone` and `wrongSide`.
- **Clash on `derived`.** alterations stored blend/grade/proportional provenance in `Piece.derived`, but seam-allowance uses `derived` for derived-piece links (`DerivedSpec` with `sourceId`). The provenance now lives in `Piece.generated`.
  - The v1→v2 migration moves an old alteration `derived` (no `sourceId`, with a blend/grade/proportional `kind`) to `generated`.
  - The sanitiser also falls back to this for safety.
- **Tests.** `app/_lib/pieces/storage.spec.ts` covers:
  - plain v1
  - v1 with seam links
  - v1 alteration provenance
  - v2 marking data
  - a round-trip
  - garbage input

## Shortcut changes (old → new)

The map is in `docs/shortcuts.md`. The registry is `app/_lib/shortcuts.ts`, and `shortcuts.spec.ts` fails on duplicate keys within concurrent modes.

| Before                                           | After                                                        |
| ------------------------------------------------ | ------------------------------------------------------------ |
| K tick marking (marking)                         | Y; K stays lock                                              |
| F piece focus (piece-model)                      | Shift+F; F stays flip along line                             |
| G align piece grain (piece-model)                | A; G stays grid                                              |
| B previous piece (piece-model)                   | P; B/. stay mark cut (clicker keys)                          |
| PageUp/PageDown piece handler                    | table-control next/previous, routed to pieces                |
| U piece undo-cut handler, piece arrow handler    | table-control undo cut / nudge, routed to the selected piece |
| , / . layout sections                            | Page Up / Page Down (routed)                                 |
| Shift+letter also fired the plain-letter control | Shift+letter is its own token                                |

**Routing.** The table-control next/previous actions (Page Up/Down, presenter, pedal, numpad, gamepad) go to:

1. layout sections, while a layout is projected;
2. otherwise pieces, when there are pieces;
3. otherwise lines.

Mark cut, undo cut and nudge act on the selected piece if there is one.

## Dropped or disabled

Nothing was dropped feature-wise. Some changes were made to reconcile branches:

- The branches' own projection-action, line-action and centre-point copies were replaced by the shared versions.
- The layout `,`/`.` handlers and the piece Page Up/Down, U and arrow handlers were replaced by routing.
- The magnify and zoom keys do nothing while multi-projector tiling is on. This matches the branch.

## Follow-up fixes (after the merges)

- **Header width (fixed).** Rarely used header tools are in a labelled "More tools" disclosure panel (`header-more-menu.tsx`). Table actions, the status pill, Open and Calibrate/Project always show. Checked at 1024, 1280, 1440 and 1920 px in both modes. Escape closes an open nested popup first, then the panel, and focus returns to the More button.
- **Two QR encoders (fixed).** `app/_lib/qr.ts` is the only encoder. Labels use `encodeQr(link, "L", { maxVersion: 10 })`. The projects tests now live in `qr.spec.ts`.
- **Two "re-cut" ideas (renamed, not merged).** They are different operations:
  - projects **Replacement piece** (`recutOf`, `project.recuts`, `?recut=`) projects a temporary copy and leaves the original's cut marks alone;
  - costume-shop **Cut again** resets the piece's own cut marks after an alteration. It is stored as `niche.cutAgainCount`, and the legacy `niche.recuts` is still read.
- **Multi-projector with refined warp (fixed).** `windowCalibration()` and `shiftWarp()` give H(W(t − offset)) to the pattern renderer, the overlays and the line tool. Tests are in `warp.spec.ts`.
- **Preset clashes (fixed).** Active drawing tools (piece outline, marking, niche tools) claim Escape/Enter/Backspace/Delete (`drawing-claim.ts`), and the table controls drop those keys meanwhile. `shortcuts.spec.ts` checks every preset.
- **Disabled Layers/Stitch buttons (intentional).** Layers is off without optional-content layers. Stitch is off before a PDF is open, or for SVG files (a one-page PDF keeps Stitch on). The buttons are now focusable (`aria-disabled`), and their tooltip says why.
- **End-to-end test.** `yarn e2e` (`e2e/`) walks the piece workflow against a production build. Bugs it found:
  - the fabric layout and the export ignored seam allowance; they now use the cut line via `withCutLine`;
  - a "Maximum update depth" loop when no calibration profile was active; the default thickness is now memoised in `useCalibrationTools`.

## Remaining risks

- **Bad commit message.** The merge-2 commit (remove-external-embeds) has stray "# Conflicts" lines in its message. It was already pushed and force-push is not allowed.
- **Escape outside drawing.** With the presenter preset, Esc still both locks and (via the routed piece cancel) leaves focus mode or deselects when no drawing tool is active. Only drawing tools take precedence.
- **Auto-detect corners.** Traced outlines keep tiny (≈0.4 pt) stair steps at corners. Per-edge seam lengths can attribute about 0.03 in of a corner to the neighbouring edge; total sizes are right.
- **Bottom-left toasts overlap (fixed on claude/gift-ready).** The restore notice is now stacked in the warnings column.
- **Not covered by tests.** The camera, WebRTC, speech, multi-window sync and a real tiled + warped projection are not covered end to end; the warp composition is unit-tested only. The e2e walk needs Playwright installed outside the project.
- **No real hardware.** Nothing on claude/gift-ready was tried with a projector. The orientation check, the TOP marker and the "Not true size" band were checked in screenshots only.

## Gift readiness (claude/gift-ready)

Branched from claude/integration (`fa91af1`) to act on the expert review for giving the app as a present. Every change is a separate commit.

- **Deployment (B1).** `vercel.json` (install without the Cypress binary, build with `next build` only), Node 22 in `package.json`, and `docs/deploy.md` with the owner's steps: import on Vercel, production branch `claude/gift-ready`, install in Chrome, open every page once online. The PWA `start_url` and file handler are now `/en/calibrate`. `reloadOnOnline` is off (C2).
- **Orientation check (B2).** `CALIBRATION_GUIDE_STEPS` in `app/_lib/calibration-guide.ts` adds "orientation" after "focus" (8 steps). It projects `drawOrientationCheck` and has no plain Next (`needsAnswer`). The grid draws `CanvasState.topLabel` ("↑ TOP"). The mount step no longer says "a mirror is fine".
- **Project blocked until calibrated (B4).** `app/_lib/projection-readiness.ts`: Project stops with "Calibrate before you project" while the points equal `getDefaultPoints()` or the calibration was never verified (`calibrationWizard` = done, `calibrationLastVerified`, the session check or a profile's `lastVerifiedAt`). "Project anyway" is remembered per calibration fingerprint in sessionStorage (`projectAnyway`). "Skip guide" on the first visit asks first.
- **Not true size (B5).** `NotTrueSizeBanner` while magnified or zoomed out; the guide's Cut step no longer suggests cutting magnified.
- **Simple mode (B3, B6, D).** `app/_lib/simple-mode.ts` (`toolSettings` in localStorage, on by default) decides each tool's place (`toolPlacement`: header / More tools / hidden), the rail (`isRailItemVisible`), overlay options and camera tools (`cameraToolsVisible`: all tools shown and the camera opt-in ticked). It is switched in Help → Settings → Tools, or with "Show all tools…" in More tools. Invert is in the header in both modes. Experimental tools are labelled "(experimental)". Keyboard shortcuts are unchanged in both modes.
- **Should-fix items.** Gamepad off until bound, and held inputs are ignored on connect (C1). The restore notice is stacked (C3). The docked card can move to the top (C4). The projected status is in a dimmed corner (C6). The stitch overlap is shown in mm and inches (C7). The home page leads with a first-evening summary (C8). The app link is pinned to `/en` (C9).
- **Not done.** C5 (grain direction question): pattern pieces are hidden in Simple mode, so it can wait until pieces are offered as a "step 2".
- **First-evening guide.** `docs/first-evening-guide.md`, and the same text under Help → First evening (`FirstEvening` messages).
- **e2e.** `e2e/piece-workflow.js` first checks the orientation step, the Project block ("Calibrate now" stays, "Project anyway" projects) and Simple mode, then switches Simple mode off for the piece walk.
