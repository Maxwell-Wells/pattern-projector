# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- Undo and redo (Ctrl/Cmd+Z, Ctrl/Cmd+Shift+Z, Ctrl+Y, or the header buttons) for moving, rotating, flipping, centring, pattern scale and line tool changes, including adding and deleting lines
- Autosave and crash recovery: the last opened file is kept on this device and reopened after a reload, with its position, lines, scale and undo history
- A small, dismissible "Restored previous session" notice
- Display style menu (palette button in the header) with a Custom theme: any line colour (presets or picker), black/dark grey/white/custom background, extra line width centred on the line, optional thin "true line" core, halo and double-line styles for busy prints
- Built-in style presets (including colour-blind-safe palettes checked for deuteranopia, protanopia and tritanopia, low glare, high visibility and low vision) and saved custom presets
- Brightness control for every theme, background level (white wash) and an option to also light the fabric outside the pattern
- Shadow aid: dimmed extensions of straight horizontal/vertical lines past their ends and corners
- Fabric contrast helper: pick the fabric colour and get the highest-contrast line colours with a preview, optionally checked for a colour-vision deficiency
- Accessibility: overlay and tool colour choice, larger projected text and larger menus
- Unit preferences: inch fractions (1/8, 1/16 or 1/32) or decimals, and cm or mm, for all measurement labels
- Fraction input for lengths such as 5/8, 1 3/8 and 24 1/2, including the calibration width and height
- Measuring tools panel: measure curves on the pattern net of seam allowance and darts, doubled for fold pieces, with a tally for finished circumference
- Measure distances and trace edges on the table, shown in large text on the projection
- Rotate the selected line to a typed angle, 45° bias guides from a reference line, and a continuous bias calculator
- Calibration test kit overlay (T): draggable true-scale test squares (10 cm or 4 in, or a custom size) with crosshairs and diagonals, long rulers with mm or 1/8 in ticks across the full calibration width and height, an optional check grid, and an edge check preset with squares in all four corners and the centre
- Calibration status badge in the menu and on the projection: calibration size, "Verified at hh:mm" or "Not verified this session", and any pattern scale, with a "Mark as verified" action
- Display checks explain browser zoom, OS display scaling, resolution changes, leaving full screen, moving the window to another screen (using the Window Management API where available) and single or mirrored displays
- Optional multi-point calibration (3×3, 4×4 or 5×5 grid) on top of the 4-corner calibration, to correct lens distortion and tables that aren't flat. Pattern, overlays and line tool are all drawn through the refined warp, and pointer input goes through its inverse
- Residual-error report on the calibration screen: per-point error, and max and RMS for the 4-corner model compared with the refined model. Points still worse than 1 mm are flagged
- Calibration profiles: save named setups (e.g. "Dining table – mat", "Floor"), each with its corners, size, units, window context, display settings, thickness and reference marks. Switch, rename, duplicate, delete, and export/import as JSON. Switching projects a test square and asks you to verify; each profile shows when it was last verified
- Guided calibration: a skippable 7-step guide (mount, display, focus target, keystone rectangle, mat size, drag corners, ruler check with troubleshooting) shown on the first visit and available from the calibration tools menu
- Material thickness compensation: enter the lens height and material thickness to scale the projection by h/(h−t) about the point under the lens. The factor is always shown on the projection and is saved per profile
- Reference marks and drift check (D): project crosshairs on physical marks to see whether the projector or table moved, and re-register from 1–4 marks (shift, rotation and optional uniform scale) without a full recalibration
- Table controls: every at-the-table action (previous/next line, mark cut and restore, nudge, rotate, flip, flip along line, recentre, magnify, zoom out, invert colours, overlays, lock, status strip) has a stable id and works from presenter clickers (Page Up/Down, B/., F5/Esc), foot pedals, the numeric keypad and game controllers (Gamepad API)
- Controls panel to remap any action by pressing a key or gamepad button, with presets for presenter clicker, 2 and 3 button foot pedals, numpad and gamepad; saved in localStorage
- Lock mode (K or the padlock button): ignores drag, touch and scroll on the pattern, disables moving buttons, shows a padlock on the projection, and only lets allowed actions through; unlocking by key takes two presses
- Optional status strip on any projection edge, sized in mm on the table, showing lock state, line number, non-1 scale, calibration size and the last action
- Nudge by a configurable step (1 mm or 1/16" by default; Shift for a larger step)
- Fabric menu: mark the fabric edge (selvage or fold) with 2 or more taps, with a warning when the edge isn't straight, and align a line tool grainline parallel to it at an optional offset
- Grain-to-edge aid: live distance from each end of the grainline to the marked edge, in mm or inch fractions, with a parallel check (within 1 mm)
- Advance fabric helper: move the pattern by an exact distance in a chosen direction, with a section counter (Section 2 of N), back and reset
- Re-registration after moving the fabric: mark 2 or more reference marks, then drag the crosshairs onto them; a least squares rotation and translation (never scaling) is applied and the residual is shown
- Reference guides menu: selvage line parallel to a table edge, centre fold line, ruler along an edge and custom lines, shown with the new "Reference guides" overlay option
- Optional minimap overlay showing the whole layout, the table, the projected area and completed sections
- Sizes and line styles menu: lists the stroke styles (colour, dash, width) in a PDF or SVG with counts, and lets each style and layer be shown, ghosted or hidden, so sizes on a single layer can be separated
- “My size”: draws the chosen layer or line style bold in a highlight colour and ghosts the other sizes, with a ghost-level slider; remembered per file
- Click a line on the pattern to choose it as my size, or to show/hide every line of its style
- Scale check on import: finds a labelled test square, reports “Test square: 10.00 cm ✓ true scale” or the error, and offers an explicit correction factor (never applied automatically); a manual two-corner check is available when no square is found
- Tile assembly in the stitch menu: guess rows and columns from page labels (A1, 1-1, Row 1 Col 1) or a page map
- Auto-detect overlap from a printed border or corner crop marks, optionally hiding the page margins outside the border
- Align pages automatically from registration marks (circles, diamonds, crosshairs), with undo
- Nudge and slightly rotate a single page to fix misaligned tiles; the export matches the viewer
- Optional page-join overlay that flags joins where lines step
- Accessibility and comfort settings (accessibility button in the menu): reduce motion, menu auto-hide time (or never hide), and larger buttons and touch targets
- Seated / limited-reach mode: define a reachable band along one edge of the table (for example 60 cm); Center and Reset, line tool align and previous/next line then centre in that band, with an optional faint outline
- Screen reader announcements for file loading, lines added or deleted, and switching between calibrating and projecting
- Accessibility audit notes in `docs/accessibility.md`
- Optional beginner guide in a collapsible side panel (size, fabric, verify calibration, layout, cut, mark, label), which experts can turn off for good
- Small dismissible warnings for classic mistakes (pattern scale not 1, mirrored pattern, calibration not checked this session, very thick lines, grainline more than 1 degree off, SVG with an assumed DPI), each of which can be silenced
- Searchable sewing glossary (about 40 terms, with diagrams) on the info page and behind a "?" button in the header
- Teaching mode: pen and highlighter drawn in pattern space, slides per file saved as a lesson, and a spotlight
- Open DXF (including AAMA/ASTM D6673 pattern DXF) and HPGL/PLT files. They are drawn at true size as SVG with layers (cut line, sew line, grainline, notches, drill holes, internal, text). A CAD file panel lists the pieces (name, size, quantity) and shows which units were used. If a DXF doesn't state its units you are asked; HPGL assumes 40 plotter units per mm and can be changed.
- `.dxf`, `.plt`, `.hpgl` and `.hpg` files can be opened from the file picker and the installed app
- Pattern pieces: separate a page into pieces with a lasso/outline tool or by clicking inside a piece (auto-detect of the closed outline); pieces show the page's true lines and can be moved, rotated (with grain lock) and flipped on their own at true scale
- Piece details: name, number, size, materials with cut quantity and pair/identical copies, cut on fold with fold line, grainline (2-point tool or a line-tool line), nap and notes, saved per file
- Pieces given only by measurements: rectangles, strips (incl. bias), circles and full/half/quarter circle skirts (waist radius from the waist measurement)
- Cutting list per material, with quantities, pairs and fold, and cut tracking per copy (hatched or ghosted when cut, progress such as 7/12, saved immediately)
- Large on-fabric labels, emphasised full-length grainline with nap arrows and a distinct fold-line pattern; the grainline can't be hidden
- Focus mode (F) with next/previous piece in cutting order (PageDown/N, PageUp/B) that brings the piece to the centre with its grain aligned
- Shortcuts for the selected piece: X mark cut, U undo cut, [ ] rotate, Shift+H/Shift+V flip, G align grain, arrow keys nudge, Escape deselect
- Seam allowances per edge: edges split at corners, edge kinds (seam, hem, fold, none), project and piece defaults (5/8", 1 cm, 1.5 cm, 6 mm and more), add an allowance to a net pattern or remove an existing one, mitred or extended-and-squared corners, hems folded back to follow the side seams, dart caps; the original outline is always kept
- Cut line and seam line projected in different line styles (solid, dashed, dotted), with cut only, seam only or both, and an option to trim the page to the cut line
- Derived pieces linked to their source and flagged when it changes: lining (shorter hem, pleat, facing area removed), facing along selected edges, interfacing, canvas and chest piece without allowances
- Simple design changes: lengthen or shorten at the hem, patch pocket with placement mark, inseam pocket bag with notches
- Truing: show two pieces aligned at a shared seam with the angle across the seam and both seam lengths, smooth or drag points; adjustments only change the projected lines
- Tailoring: roll line with break point and optional pad-stitching guide lines, roll tape strip
- Alterations (Pieces panel, Alter tab): non-destructive, undoable and re-appliable list of operations on piece outlines; the original is always kept. Slash-and-spread/overlap with hinge, pivot, dart rotation, dart close and dart to gathers; notches, darts, markings and grainline move with the geometry and related pieces are flagged for review
- Guided alterations: lengthen/shorten with seam re-truing, FBA/SBA, swayback, broad/narrow back, forward shoulder, sloped/square shoulder, full/thin bicep, full/flat seat, with before/after overlay; save them as recipes and apply to another pattern
- Muslin feedback (pinch-out / add-at amounts converted to wedge, slash or edge alterations) and seam walking (compare two edges, difference and ease between notches)
- Grading by per-point grade rules (x/y per size step) and a separately labelled proportional approximation (not grading); size blending between two outlines at bust/waist/hip with a transition length
- Sizing tab: dated measurement profiles for several people (stored locally only), size chart recommendation and ease per zone against finished garment measurements entered or measured from pieces
- Altered and derived pieces are drawn as vector outlines (the raster image is not warped)
- Fabric layout (opt-in, new side-menu button): fabric profiles with usable width, length, fold, nap direction, straight/half-drop repeat, stretch, right side, shrinkage, print skew, border print and flaws, assigned per material (shell, lining, interfacing…) with one layout each
- Layout planner: virtual fabric with used length, efficiency and overlap/blade-gap checks; grain-locked placement (lengthwise, crosswise or bias per piece), nap enforcement with a per-piece override, mirrored pairs on single layer and one pair per piece on folded fabric, fold pieces snapped to the fold or unfolded, locking and manual adjustment
- Auto-nesting that keeps grain, nap, fold, blade gap, flaws, border alignment and plaid/stripe matching, with optional grain tolerance and multi-size, multi-ply production markers
- Plaid and stripe matching points with the repeat grid; border-print alignment; follow the grain or an off-grain print
- Pre-flight check listing specific problems (missing pieces, two left sleeves, half a back, overlaps, flaws, nap, fold, matching, materials without fabric), each acceptable knowingly
- Yardage estimate per fabric width from a real layout, stash check for remnants with the pieces that don't fit, quilting unit generators (HST, QST, flying geese, strips and sub-cuts), zero-waste leftover view that turns leftovers into pieces, saved layouts per fabric width, and the designer's cutting diagram as an underlay
- Project layout: the layout at true scale on the table, one table-length section at a time (, and . to change section), with live dragging of pieces over the fabric, tap-to-mark flaws, and shrinkage compensation always shown while active
- Markings per piece (notch single/double/triple snapped to the outline, dot, drill hole, dart, pleat/tuck, buttonhole, pocket, placement line, fold line, text), added with a small toolbar in the pieces panel (Marks tab), stored with the piece (storage version 2, older data is migrated)
- Marking mode (Shift+M): cut pieces and the selected piece show only their markings, large and high-contrast with the outline kept faint; symbol size is adjustable while positions and line lengths stay exact
- Wrong-side marking: flip a piece (W) to mirror its markings and outline for marking the back
- Per-piece marking checklist with a highlighted current mark (K tick and next, J previous), progress saved
- Marking method tips by fabric and mark type (snip, outward triangle, tailor's tack, chalk, heat-erase pen, thread trace, awl) and notch style setting (snip, outward triangle, pattern style); snips are limited to half the seam allowance
- Right-side placement view that projects only pockets, buttonholes and placement lines
- Projects page (reachable from the home page): list, create, open, rename, delete, search by name, designer, garment, fabric, tags and notes, with first-page thumbnails; export/import a project as one JSON file including its pattern files. Everything is stored locally (IndexedDB and localStorage)
- Project panel in the side menu: sizes, session summary (cut this session, what is left per material, notes), bundles by garment unit or step with a checklist, notes and photos on the project, a piece or a seam, named versions with restore (the current state is saved first) and comparison
- Printable label sheet (PDF) with piece name, size, material, quantity, L/R indicator, project name and an optional QR code deep link to the piece; label text for chalk or pen projected inside the cut line (e.g. BACK L 2/2 with a grain arrow)
- Single-piece re-cut from the current pieces or any saved version, optionally over a true-size block-fused rectangle with a fit check; instruction PDF attached to the project, shown in a side panel or a second window with piece names and numbers highlighted
- Rare, dismissible warnings for the selected piece: pair copy not mirrored on a single layer, grain more than 2 degrees off, nap reversed
- Export panel (side menu): true-scale PDF projector file (source page embedded as clipped vector content, raster fallback) with 10 cm and 4" test squares; tiled PDF for Letter or A4 with margins, overlap, page labels (A1, A2…), alignment marks, a page map and a test-square page; SVG in mm with layers for outline, grainline, labels and markings; DXF with AAMA-style layers (1 outline, 7 grainline) and piece blocks with name, size and quantity; layout image (PNG). Exports keep the designer's copyright text detected on the source page and always credit the source file; they are personal copies
- Modes menu with optional tool sets built on pattern pieces: leather (quality zones, flaws, backbone/stretch arrows, no-pin hints, warnings for pieces on avoid zones or flaws, hand-stitching line and holes at a chosen pitch), fabric outline capture (trace a hide or remnant by tapping, saved per project, pieces outside it are reported), quilting (square, HST, QST, flying geese and strip-set cut sizes with 1/4 in allowance, fussy-cut windows, cut N identical, rotary-cut lists, yardage per fabric), cosplay/foam (per-edge bevel annotations, material thickness, mirrored L/R copies) and costume shop (performer names on labels, performer filter, single-piece re-cut, period-pattern notes)
- Companion controller (remote): a second window on the same device or a phone on the same Wi-Fi can drive the projector with large buttons (next/previous line, mark cut, nudge, rotate, flip, recentre, invert, grid, magnify, zoom out) and shows a live, pinch-zoomable picture of the mat. Open it from "Connect remote" in the header. No server is involved: windows talk over BroadcastChannel, phones over a WebRTC data channel paired by QR codes (local network only, host candidates, no STUN). See docs/companion-controller.md.
- Dependency-free QR code encoder and a versioned, unit-tested remote message protocol
- Voice commands (opt-in, off by default): next, previous, mark cut, nudge, rotate, flip, center, invert, line colors, grid, magnify, zoom out and stop listening, with an optional wake word, listening indicator, on-screen confirmation and beep. Uses on-device speech recognition where the browser supports it; cloud recognition must be allowed explicitly. Commands that move the pattern need a clear match.
- Camera tools (on-device, images never leave the browser): camera-assisted calibration with printable fiducial markers (or clicked mat corners), projected dot sequence, honest accuracy report in mm, reviewable and editable corners with restore of the previous ones
- Calibration drift check: reference marker frame stored after calibration, "Check drift" with movement in mm, optional passive idle check with a non-modal warning, and a projector check with a quick re-registration proposal
- Fabric-adaptive line colour suggestion from a camera sample (white, green, yellow, cyan, magenta, red)
- Fabric sticker tracking with an explicit "Re-align now" (never moves the projection by itself)
- Projected table buttons pressed by holding a hand over them for one second
- Digitize page: photograph a pattern on a cutting mat or on a printable calibration sheet (PDF with corner markers, detected automatically) and get a true-scale image. Perspective is corrected, optional radial lens correction (k1, k2) is estimated from extra points and straight lines, several photos can be joined through shared points, and an estimated accuracy is shown. All processing is on-device in a Web Worker.
- Line tracing: adaptive threshold or single-colour filter, centre-line or outline tracing, simplification and smoothing, pick an outline from overlapping lines, straighten, notch marks and a grainline.
- Save the result as an SVG sized in millimetres with layers "Traced outline", "Notches", "Grainline" and "Reference photo", download it or open it directly in the projector.
- Multi-projector tiling (CAL-09): cover a long table with several projectors, each in its own browser window. Every window calibrates to a region of a shared table frame, windows sync the pattern (file, position, layers, theme, overlays) over BroadcastChannel, the overlap gets complementary gamma-corrected edge-blend ramps, and a seam-check crosshair grid shows alignment across windows. Opt-in from the new "Multi-projector" header button; single-projector use is unchanged.
- Deployment settings for Vercel (`vercel.json`) and `docs/deploy.md`: how to host the app, install it in Chrome and make every page work offline
- Guided calibration: a new "Check the image isn't mirrored" step after focusing projects big writing, the word TOP and an arrow to the right, and asks whether it reads normally from where you stand. If not, it explains how to change the projector's Front / Rear / Ceiling mode. The guide has no plain "Next" on this step
- The calibration grid shows "↑ TOP" inside its top edge, so a mirrored or upside-down projector is visible on every recalibration
- "Project" now stops with a "Calibrate before you project" card while the grid is still the untouched default, or the calibration was never checked with a ruler: "Calibrate now" opens the guided calibration, "Project anyway" goes ahead (and is remembered for that calibration until the browser closes)
- While magnified or zoomed out, a large "Not true size – press M to cut" (or Z) band is projected across the top of the table
- Simple mode, on by default (Help → Settings → Tools, or "Show all tools…" in More tools): the header keeps undo/redo, flip, rotate, centre, magnify, invert, lock, the calibration badge, Open and Calibrate; the side rail keeps Stitch, Layers, My size and Scale; More tools keeps display style, units, overlay options, line weight, calibration tools, the line tool, measuring tools, controls and help. Pattern pieces, fabric layout, projects, export, modes, fabric and guides menus, the minimap and guides overlays, teaching, accessibility, mail, zoom out (Z still works) and the experimental tools are hidden until "Simple mode" is unticked. Nothing is removed
- The calibration guide card (and the verification and drift-check cards) has a "Move card to top" / "Move card to bottom" link, so it doesn't cover the bottom grid line you are lining up. The choice is remembered
- The stitch overlap fields show their value in millimetres and inches too, for example "= 25.4 mm · 1″"
- A printable first-evening guide (`docs/first-evening-guide.md`), also in the app under Help → First evening
- Run locally from a desktop icon, without hosting (`docs/run-locally.md`): one-time setup scripts for Windows, macOS and Linux (`local/setup-*`) install and build the app and create a "Pattern Projector" desktop icon. The icon starts the production server in the background on `localhost:3737` (bound to 127.0.0.1 only) if it isn't running, waits for it, and opens the calibration page in a Chrome or Edge app window (or the default browser). Logs go to `local/logs/`; `node local/launch.js --stop` stops the server

### Changed

- Keyboard shortcuts from all features are listed in one registry with a test against clashes (see docs/shortcuts.md). Next/previous, mark cut, undo cut and nudge keys (Page Up/Down, B, U, arrows, clicker, pedal, numpad, gamepad) now act on layout sections, pattern pieces or lines, whichever you are working on. Changed keys: marking tick K → Y (K stays lock), piece focus F → Shift+F, align grain G → A, previous piece B → P, layout sections , / . → Page Up / Page Down. Shift+letter no longer also triggers the plain-letter control.
- Voice commands and the companion remote refuse to move a locked pattern.
- YouTube videos are click-to-load (via youtube-nocookie.com) instead of loading on page open, and the Buy Me a Coffee widget script is removed. The donation links remain as plain links; no third-party requests are made until you click.
- Flip lines are dash-dot and unselected line-tool lines are dashed, so they don't rely on colour alone
- "Save window size and continue" now marks the calibration as unverified (shown prominently in the badge and on the projection) and logs the override
- Verification resets when the calibration points or the display context change
- Errors no longer open a modal over the projection while projecting
- Arrow keys now nudge by the configured step instead of an accelerating quarter inch/half cm
- The “×scale” label on the projection shows up to 4 decimals
- All icon buttons have accessible names; toggles expose their pressed or expanded state
- Dropdown menus (overlay, line weight, language) work fully from the keyboard: arrow keys, Home/End, Escape returns focus
- Dialogs keep focus inside, close with Escape and return focus to where it was
- Keyboard focus is always visible; tooltips also appear on keyboard focus
- The operating system's reduce-motion setting is respected
- Header rotate/flip/recentre handlers moved into a shared hook used by both the header and the remote
- The two "re-cut" features have distinct names: the projects one is now "Replacement piece" (project a temporary copy of one piece to cut a spare; cut marks untouched), the costume-shop one is "Cut again" (reset a piece's own cut marks after an alteration, counted and noted). The costume counter is stored as `niche.cutAgainCount`; the old `recuts` key is still read
- `yarn e2e` runs a repeatable end-to-end walk of the piece workflow in Chromium against a production build (`e2e/`, needs Playwright; not part of the jest suite): open a generated PDF, auto-detect and lasso pieces, grainlines, cut quantity, seam allowance, fabric layout, stepping, mark/undo cut, reload persistence, tiled PDF export, projects and remote pages. It fails on console errors or requests to non-local hosts
- One built-in QR encoder (`app/_lib/qr.ts`) now serves both the companion-remote pairing code and the piece-label QR codes; labels cap the code at version 10 as before
- Disabled side-menu buttons (Layers when a pattern has no layers, Stitch before a PDF is open or for SVG files) stay greyed out but can be focused, and their tooltip, now shown to the right of the rail, explains why they are unavailable
- The header fits from 1024 px wide: the table actions (undo/redo, flip, rotate, recentre, magnify, zoom out, line tool, measuring tools, lock), the calibration status, Open and Calibrate/Project stay visible; display, units, overlays, line weight, calibration tools, multi-projector, remote, controls, voice, teaching, accessibility and help moved into a labelled "More tools" panel (Escape closes nested popups first, then the panel)
- The installed app opens `/en/calibrate` (English), and file handling uses the same page
- The mount step no longer says "a mirror is fine": with a mirror, set the projector to Rear mode so the image is not reversed
- "Skip guide" on the very first visit asks "Have you used a projector for sewing before?" before skipping
- The beginner guide's Cut step no longer suggests cutting while magnified: magnify to look, press M again before you cut
- Invert colours is back in the header
- Experimental hardware features (multi-projector, phone remote, voice) are only shown with all tools, labelled "(experimental)". Camera tools are no longer rendered unless all tools are shown and "Camera tools (experimental)" is ticked in Help → Settings, and their button moved to the bottom right, so it no longer covers the Stitch menu button
- Game controllers are no longer listened to by default. Binding a gamepad button, choosing the gamepad preset or ticking "Use game controllers" in Controls turns them on
- The projected calibration status ("24×16 in · Not verified this session") is drawn small and dimmed in the bottom-right corner of the screen instead of next to the grid, where it landed on cut lines. "Display changed" alerts stay bold and full strength
- The home page starts with a five-step "Your first evening" summary; the long tool reference is folded under "All tools (reference)". "Digitize from photos" is labelled experimental

### Fixed

- A "Maximum update depth exceeded" render loop on the calibrate page when no calibration profile was active: the default thickness settings were a new object on every render, which re-ran the calibration transform effect
- The fabric layout (nesting, collisions, length used, yardage) and the piece export now use the cut line when a piece has a seam allowance. Before, they used the net outline, so a 1.5 cm allowance was missing from the layout and the exported files
- With the presenter or 3-pedal control preset, Esc and Enter no longer lock the pattern or mark a cut while you draw a piece outline, a marking or a niche-mode shape: an active drawing tool now owns Escape, Enter, Backspace and Delete. The shortcut registry test now checks every preset
- Multi-projector tiling with refined (multi-point) calibration: the window's table offset is now removed before the warp is applied (screen = H(W(t − offset))), for the pattern, overlays and line tool alike. Before, the warp was applied to table coordinates and then shifted, so a tiled window with a refined calibration drew in the wrong place
- Line tool lines are saved per file and restored when the file is reopened (they were lost on reload)
- The pattern's position and pattern scale are restored when a file is reopened
- The failing `toMatrix3d` unit test and TypeScript errors in `geometry.spec.ts`
- Exported stitched pages now honour page rotation and crop box origins like the viewer
- Reopening a file restores where the pattern was left; the saved position was previously written but never read
- Tab no longer gets stuck selecting calibration corners: press Escape to release it
- Single-key shortcuts and arrow keys no longer fire while typing in a field, using a menu or a dialog
- Stepper +/- buttons can be used from the keyboard
- Line menu buttons no longer lose keyboard focus after being pressed
- Keyboard shortcuts no longer fire while typing in a text field
- The page no longer reloads when the network comes back, which left full screen in the middle of cutting
- A gamepad axis that rests off-centre when the controller connects (a drifting stick, a USB pedal) no longer nudges the pattern
- "Restored previous session" and the bottom-left warnings (such as "Calibration not checked") are stacked instead of drawn on top of each other

### Removed

- Google Analytics tracking and unused analytics packages (@next/third-parties, @vercel/analytics, @vercel/speed-insights)

## [1.3.0] - 2025-06-25

### Added

- Slovenščina and Norwegian Bokmål translations

### Changed

- When the page range is a single page, +/- buttons changes the page
- Enter full screen only in calibrate

### Fixed

- Calibration warning popping up when dragging on Chromecast
- Mismatch between exported and viewer stitched pages overlap

## [1.2.1] - 2025-04-29

### Fixed

- Regression where line tool stays constrained after holding shift

## [1.2.0] - 2025-04-23

### Added

- Side menu for stitch, layers, and scale menus
- Scale menu for changing the pattern scale
- "Open With Pattern Projector" for PDF files on desktop, when installed with Chrome/Edge
- Show a pop up when there's an error
- Change page range in stitch menu with +/- (use + to throw beginning pages at the end e.g. for instruction pages)
- Option to arrange stitched pages by column order
- Support for SVG (with layer visibility toggling)

### Changed

- Hide all layers button only switches to show all when all layers are hidden
- Line menu tools are horizontal and below the header
- Stitch menu is opened when the file has multiple pages, or the layer menu is opened if only one page & layers
- Languages in the language switcher are sorted alphabetically
- If no file is open, pressing the "Project" button will open the file picker
- Able to drag outside of PDF

### Fixed

- Bug on international keyboards that was causing key collisions (comma key was triggering magnify tool)

### Removed

- Flags from the language switcher

## [1.1.3] - 2024-11-19

### Fixed

- Allow width and height to be deleted

## [1.1.2] - 2024-10-23

### Fixed

- Don't allow zero for width and height
- Export with the largest page size to avoid incorrect overlap when different sized pages in range

## [1.1.1] - 2024-10-03

### Added

- Mail button for me to send messages

## [1.1.0] - 2024-09-26

### Added

- Export PDF button that saves the PDF with selected layers and stitched pages
- Save visible layers by file per browser/device
- Magnify button to zoom in PDF where tapped or clicked
- Zoom out button to zoom the whole PDF to be shown on the screen, then click a spot on PDF to zoom into that point
- Auto hide the menus after timeout
- Status icons that indicate when a PDF is loading and for when line thickness is updated
- A troubleshooting guide for when the calibration grid doesn't match the mat grid

### Changed

- Always show stitch menu button regardless of the number of pages in the PDF
- Menus are translucent to see pattern through them
- Stitch menu icon moved to the left (above the layer menu)
- Stitch menu wraps on smaller devices
- Disabled rendering of PDF links
- A single page PDF is centered on load
- Larger custom PDF viewer messages
- Different button colors for subdomains: blue for beta, purple for main, and black/gray for old
- Switched from Vercel Analytics to Google Analytics

### Fixed

- Close overlay options menu on click outside
- Warning no longer flashes when dragging on Android, Chromebook, and in Firefox
- Full screen icon enter/exit swapped to be correct versions
- Calibration is saved on keyboard input (not just mouse click)
- Calibration corners no longer stick to cursor on mouse up
- Saving stitched PDF respects multiple copies of the same page (e.g. multiple empty pages)

### Removed

- Hide and show main nav (replaced by auto hide)

## [1.0.2] - 2024-05-25

### Changed

- Line weight adjustment is a dropdown instead of input box
- Reset stitch menu horizontal/vertical on new file open
- Border overlay turned off by default
- Automatically go back into full screen when PDF is opened
- Calibration warnings more descriptive with button to return to full screen

### Fixed

- Menus flickering with large PDFs
- Horizontal and vertical offsets in stitch menu are reset when a new PDF is opened
- Line weight is reset when new PDF is opened

### Removed

- Shift to lock axis when dragging PDF (use arrow keys to move instead)

### Added

- Line tool to rotate to horizontal, mark lines on PDF, flip about the line, move based on the line's length, move between lines, and drag end of measurement line
- Save stitch settings by file to browser/device
- Wrong side overlay that shows dots when pattern is flipped
- Install app button
- Keyboard shortcuts for frequently used tools
- Stepper buttons for incrementing and decrementing columns and horizontal/vertical inputs in the stitch menu
- Disabled layer menu icon when no layers in PDF
- Shift-Tab to move counterclockwise around calibration grid
- Buy me a coffee widget to landing page
- Cursor changes from grab to grabbing hand when dragging
- Selected corner on calibration grid is colored

## [1.0.1] - 2024-04-15

### Added

- Redirect to calibration page when full screen mode is changed or window is moved/resized when projecting
- Check for when calibration page size or location has changed since last projection

### Changed

- Speed up line weight change and movement in Firefox
- Layer menu title and show/hide all is always visible when menu is open
- Scroll bar is shown when the number of layers is greater than the size of the menu

### Fixed

- Apply line weight changes before perspective change to stop disappearing lines when moving

### Removed

- Full screen button from projection page (needed to ensure accurate calibration)

## [1.0.0] - 2024-04-06

### Added

- Spanish translation
- Move tool for calibrating on touch devices
- Drag edges of calibration grid

### Fixed

- Line weight works for colored lines
- Can drag PDFs in Firefox

### Changed

- Arrow key movement happens by 1/2 cm or 1/4 inch

### Removed

- Colored corners on calibration grid
- Press and hold calibration corners to slow down movement

[unreleased]: https://github.com/Pattern-Projector/pattern-projector/compare/main...beta
[1.3.0]: https://github.com/Pattern-Projector/pattern-projector/releases/tag/v1.3.0
[1.2.1]: https://github.com/Pattern-Projector/pattern-projector/releases/tag/v1.2.1
[1.2.0]: https://github.com/Pattern-Projector/pattern-projector/releases/tag/v1.2.0
[1.1.3]: https://github.com/Pattern-Projector/pattern-projector/releases/tag/v1.1.3
[1.1.2]: https://github.com/Pattern-Projector/pattern-projector/releases/tag/v1.1.2
[1.1.1]: https://github.com/Pattern-Projector/pattern-projector/releases/tag/v1.1.1
[1.1.0]: https://github.com/Pattern-Projector/pattern-projector/releases/tag/v1.1.0
[1.0.2]: https://github.com/Pattern-Projector/pattern-projector/releases/tag/v1.0.2
[1.0.1]: https://github.com/Pattern-Projector/pattern-projector/releases/tag/v1.0.1
[1.0.0]: https://github.com/Pattern-Projector/pattern-projector/releases/tag/v1.0.0
