# Pattern Projector (claude/integration): readiness review for a Christmas gift

I reviewed this as a patternmaker and projector-sewing teacher. I walked the app in Chromium at 1920x1080 (projector size) and 1440x900 (laptop size) against a production build (`next start`, build current with `fa91af1`). I used two test patterns I generated with true-scale lines, a 1 in square, a 10 cm square and three size layers as PDF optional content:

- `files/practice-dress-tiled.pdf`: a cover page plus a 3x2 grid of Letter tiles labelled A1–C2, with border lines.
- `files/practice-dress-a0.pdf`: a single 48x36 in copy-shop sheet.

I also ran the repository's own `e2e/piece-workflow.js` against the server. It passed, with no console errors and no external requests. Screenshots are in `/tmp/claude-0/s/851160615137/scratchpad/review/shots/`. The e2e screenshots are in `.../review/e2e/`.

---

## A. Verdict

I would not hand this over on Christmas morning as it stands. I would after about a day of focused work. The core of the app is sound, and in places very good: calibration, true scale, tile stitching, size layers, the lock and "next day" recovery all work. Measured on screen, 1 in is 48 px and 10 cm is 189 px at the calibrated density, and tiles butt-join exactly. But there are two problems:

- **There is nothing to open.** This fork has no hosting, so she has no URL.
- **She would face about 38 top-level buttons on her first evening.** About a third of them drive hardware nobody has tested.

**The single biggest risk is a projector set up in a way the app can't see:** a mirror or the wrong front/rear/ceiling mode, a sagging tripod, or a calibration she skipped or only roughly did. The pattern then lands on the fabric mirrored or off-scale while the app looks confident. The calibration guide even suggests a mirror ("a mirror is fine"), but never asks her to check that projected text reads the right way round. Fix the access problem, hide the experimental hardware, add the orientation check, and I would give it with a printed one-page guide (section F).

---

## B. Must fix before Christmas (ranked)

### 1. There is no way for her to reach this version of the app

- **What she'd experience:** Nothing to open. If she searches "Pattern Projector" she lands on the upstream site (patternprojector.com), which is a different, older app. None of the calibration guide, test kit, lock or size isolation is there.
- **Where:** The repo has no deployment config: no `vercel.json` and no deploy workflow in `.github/`. `package.json` only has `next start`. The app needs a Node server because `middleware.ts` does the locale redirect, so static hosting won't do.
- **Why it matters:** The service worker, the "Install App" button, the camera and the phone remote all need HTTPS or `localhost`.
- **Fix:**
  1. Freeze a `gift` branch from this commit.
  2. Deploy it to Vercel (free tier; it supports Next 13 middleware) to get an HTTPS URL.
  3. On her laptop, in Chrome or Edge, open the URL and use "Install App".
  4. Visit **every** page once while online: `/`, `/en/calibrate`, `/en/projects`, and `/calibrate` (the PWA `start_url` in `app/manifest.js:5`).

  I tested offline: `/en/calibrate` and `/calibrate` load offline once visited (`shots/27-offline-calibrate.png`). `/en/projects` fails offline if it was never opened online.

  The fallback is to run `yarn build && yarn start` on her laptop and bookmark `http://localhost:3000/en/calibrate`. That works fully offline but needs a terminal, which is not gift-friendly.

### 2. No check that the image isn't mirrored, and the guide suggests a mirror

- **What she'd experience:** She mounts the projector overhead, or bounces it off a mirror as step 1 says she may (`messages/en.json:822`). Or the projector is left in "Rear" or "Front-Ceiling" mode. She then drags each grid handle to the nearest mat corner, which is the natural thing to do.
  - The calibration takes on the mirror, because a 4-corner homography can represent a reflection. The convexity check in `app/_lib/geometry.ts:359` accepts it.
  - Every pattern is then projected **mirror-image**. Lines still measure true, so the ruler check in step 7 passes.
- **Why it matters at the table:** Asymmetric pieces come out on the wrong side: an asymmetric front, a single sleeve, a pocket placement, a one-way print cut single-layer right-side-up. She cuts a "left front" that is actually a right front.
- **Fix:** In `app/_components/calibration/calibration-wizard.tsx`, add a check to the focus step or the keystone step. Project large non-symmetric text plus an arrow labelled "→ this way to the RIGHT".
  - Ask: "Does this text read normally from where you stand, not backwards?"
  - If not, the advice is: "Change the projector's projection mode (Front / Rear / Ceiling) in its own menu, then start again."
  - Change step 1's "(a mirror is fine)" to "(if you use a mirror, set the projector to Rear mode so the image is not reversed)".
  - Also make the calibration grid's "24"" and "16"" labels non-symmetric, for example with an "↑ TOP" marker, so a mirrored setup is visible on every recalibration.

### 3. The floating camera button covers the Stitch menu toggle, and camera tools show everywhere

- **What she'd experience:** A circled camera icon sits permanently at the top-left of the projection. It sits exactly on top of the first side-menu button, "Show/Hide stitch menu": `elementFromPoint(30,95)` returns the camera button's icon, and the stitch toggle at (10,72) is underneath it.
  - She cannot reopen the stitch menu after closing it, unless she happens to hit its top few pixels.
  - Clicking the camera opens "Camera tools" (start camera, print markers, run calibration), which is meaningless without a webcam.
  - See `shots/07-tiled-opened.png`, `11-stitched.png` and `23-camera-panel.png`.
- **Where:** `app/_components/camera/camera-tools.tsx:260` (`fixed left-2 top-20 z-40`), rendered unconditionally from `app/[locale]/calibrate/page.tsx:2918`.
- **Why it matters:** Stitching is step one for every print-at-home pattern.
- **Fix:** For the gift, don't render `<CameraTools>` at all unless an "Experimental: camera tools" setting is on. If it stays, move it into the side rail, not floating over it.

### 4. She can project with a calibration she never did

- **What she'd experience:** On the first visit she clicks "Skip guide" (or closes it) and then "Project". She gets an untouched default grid.
  - The default corners are 20–80 % of the window (`page.tsx:786`), so the default grid is 16:9 while the default size is 24x16 in.
  - On a 1920x1080 projector the default grid is 48 px/in across and 40.5 px/in down. The 4 in test square projects as a rectangle: 192 x 162 px in `shots/37-testkit.png`.
  - The only signal is a small orange "Not verified this session" badge and a toast with an "I checked it" link.
  - A first-timer thinks "I calibrated" because she saw a grid.
- **Fix:** When "Project" is pressed and the points still equal `getDefaultPoints()`, or the calibration has never been verified, show a blocking card instead of a toast:

  > You haven't matched the grid to your mat yet. Patterns will be the wrong size. [Calibrate now] [Project anyway]

  Make "Skip guide" on the very first visit ask "Have you used a projector for sewing before?" before it skips.

### 5. The beginner guide tells her to use magnify while cutting

- **What she'd experience:** The Help panel's "Cut" step says "Use magnify to see fine lines." (`messages/en.json:1423`).
  - Magnify enlarges the pattern around a point. Anything cut while it is on is the wrong size.
  - The status changes to "not true scale", but she is looking at the fabric, not the badge.
- **Fix:** Reword to: "To check a fine detail, magnify (M) to look, then press M again **before** you cut. Never cut while magnified or zoomed out."
  - Better still, while magnified or zoomed out, project a large, high-contrast "NOT TRUE SIZE – press M to cut" banner across the table, not only the small status text.

### 6. The default screen is overwhelming, and the hardware features sit in the open

- **What she'd experience:** After pressing Project she sees:
  - 12 header icons;
  - an 11-button side rail (stitch, layers, sizes and line styles, fabric layout, pattern pieces, project, export, modes, scale, fabric, guides);
  - a floating camera button and a Help tab;
  - a "More tools" panel with 13 more entries, starting with **Multi-projector**, then Display style, Overlay options, Calibration tools, Controls, Teaching mode, Invert colours, Units, Line weight, Connect remote, Voice commands, Accessibility, Help.

  The pattern-pieces panel alone has 10 tabs (Pieces, Cutting list, Add by size, Allowances, Derive, True, Marks, Alter, Sizing, Display) (`shots/21-more-tools.png`, `30-pieces-panel.png`). The UI went from 219 strings at the fork point to 3,297.

  Meanwhile **Invert colours**, the one thing every projector sewist uses in the first five minutes, moved out of the header into "More tools". The `I` key still works.
- **Why it matters:** She'll click by curiosity. Multi-projector, Teaching mode, Modes (leather, quilting, foam, costume), Fabric layout and Alter all change what is drawn on the table. A beginner cannot tell a mode she switched on from a broken pattern.
- **Fix:** Add one "Simple mode" setting, on by default, that hides everything listed as "hide" in section D (one flag checked in `header.tsx` ~l.550–700 and `menus/side-menu.tsx`). Put Invert back in the header. Put "Show all tools" in Help → Settings so she can grow into them. This is a day's work, and it removes most of the day-one risk in section D in one go.

---

## C. Should fix if time allows (ranked)

1. **A connected gamepad is listened to by default and can creep the pattern.**
   - `gamepadEnabled: true` (`app/_lib/table-controls.ts:566`).
   - Axis 0/1 at ±0.5 nudge the pattern (`:394–397`), with auto-repeat every 120 ms after 400 ms (`:214–215`).
   - On first connect the "already held" filter is skipped (`app/_hooks/use-table-controls.ts`, the polling loop). A USB pedal or game controller whose axis rests at −1 or drifts will keep nudging the pattern 1 mm at a time while it is unlocked.
   - Fix: default to off, and turn it on only after she binds a button in Controls.
2. **"Reload on online" can kick her out of full screen mid-cut.**
   - `next.config.mjs:9` `reloadOnOnline: true` reloads the page whenever Wi-Fi drops and returns. Recovery restores the pattern, but full screen is lost, and the next screen is a "Display changed: not true scale" card over the projection (`shots/28-nextday-smaller-window.png`). That is correct, but alarming.
   - This setting predates the fork. Set it to `false`.
3. **Two toasts stack in the bottom-left corner after every reload.** "Restored previous session" sits on top of "Calibration not checked", which hides the warning's buttons (`shots/29-help-panel.png`). This is listed as known in `docs/integration-notes.md`. Stack them, or merge them into one card.
4. **The calibration guide card covers the bottom middle of the grid.** `DockedCard` is fixed bottom-centre at z 160 (`app/_components/calibration/docked-card.tsx:19`). Once she enlarges the grid to the "largest rectangle" the guide asks for, the card is projected over the bottom grid line she is trying to line up. Add a "move card to top" toggle, or auto-dock it to the side away from the dragged corner.
5. **A freshly drawn grainline reads "Grain off by 90.0°".** The default `grainAxis: 0` means "fabric runs left–right on the table" (`app/_lib/pieces/storage.ts:445`). A vertical grainline is flagged straight away (`e2e/04-grain-and-cuts.png`). Ask once, "Which way does your fabric run on the table?", with a picture. Only matters if Pieces stays visible.
6. **The calibration status is projected onto the cutting area.** "24×16 in · Not verified this session" is drawn in the line colour inside the pattern area (`shots/11-stitched.png`). It's a good reminder, but it overlaps cut lines. Draw it in a fixed corner outside the calibrated rectangle, or a little dimmer.
7. **Stitch overlap is shown in points**, the "Horizontal / Vertical Overlap (pt)" fields. Auto-detect handled my file perfectly, but when it fails she has to guess in points. Show mm or inches next to the field, as the auto-detect notice already does ("25 mm").
8. **The home page describes the old app.** It talks about clicking "invert" in the header and doesn't mention the calibration guide, test kit, lock or "My size" (`shots/01-home.png`). Replace the "Tools" list with a five-line "first evening" summary (section F).
9. **Mixed languages if her browser isn't English.** Other locales have 16–237 strings and fall back to English per key (`i18n.ts`), so a German or French browser gets a half-translated mix. Pin the gift link to `/en/...` if that suits her.

---

## D. Hide, disable or label "experimental" for the gift

**Default view I'd ship.**

- **Header:** Undo/Redo, Flip H/V, Rotate, Centre, Magnify, Invert (put back), Lock, calibration badge, Open, Calibrate.
- **Side rail:** Stitch, Layers / My size (ideally merged into one), Scale.
- **More tools:** Display style, Overlay options (grid, paper sheet, test kit), Calibration tools, Units, Line weight, Help.
- **Elsewhere:** The Help tab stays.

| Feature | Recommendation | Reason |
| --- | --- | --- |
| Camera tools (calibration, drift, fabric colour, stickers, table buttons) | **Hide** (not rendered) | Covers the Stitch toggle (B3); needs a webcam aimed at the table; untested. It's well designed — "nothing is applied until you accept", the table buttons only do drift/theme/hide — so it's safe to bring back later. |
| Multi-projector | **Hide** | First item in More tools, so the most likely curiosity click. Needs several projectors and windows. Single-projector keys are preserved (`scopedKey`, `multi-projector.ts:633`), but it changes calibration storage scope and syncs patterns between windows. |
| Connect remote (phone) | **Hide, or label "Experimental"** | Needs the app hosted, both devices on the same LAN with no client isolation, mDNS working, and two-way QR scanning (laptop webcam + `BarcodeDetector`). Commands are discrete and refused while locked, so it's safe, but likely to fail and frustrate. The same-computer second window works; keep that only if she has two screens. |
| Voice commands | **Hide** (already off by default) | Off by default, moving commands need a clear match and are refused while locked. Untested speech in a room with a projector fan and rotary cutter. No harm, low value on day one. |
| Controls (clicker / pedal / gamepad remap) | **Keep in More tools, set gamepad off by default** (C1) | Useful once she owns a clicker; the gamepad default is the risk. |
| Teaching mode | **Hide** | Draws on the pattern; looks like pattern lines to a beginner. |
| Modes (leather, quilting, foam, costume) | **Hide** | Off by default, but each adds tools and overlays she will mistake for pattern content. |
| Fabric layout / auto-nesting / Project layout | **Hide** | Opt-in and impressive, but "Project layout" replaces the pattern view with rotated, grain-locked pieces and its own sections. Day-one confusion guaranteed (`e2e/08-layout-projected.png`). |
| Pattern pieces (lasso, seam allowance, alterations, grading, marking mode, cutting list) | **Hide for Christmas, offer as "Step 2" later** | Works end to end (e2e passed), but 10 tabs. Seam-allowance add/remove can double an allowance on a pattern that already includes it — a classic beginner error. |
| Project panel / Projects page / Export | **Hide the rail buttons; leave the Projects page reachable from home** | Local-only storage; fine later. |
| Fabric menu (selvage marking, advance fabric, re-registration), Reference guides, Minimap | **Hide** | Real value for long yardage, but needs a confident user. |
| Measuring and bias tools | **Keep under More tools** | Harmless, and handy for checking. |
| Digitize from photos (home page) | **Label "Experimental"** | Accuracy depends on her phone camera; it shows an estimate, which is honest. |
| Multi-point (3x3–5x5) refined calibration, thickness compensation, reference marks / drift | **Keep, under Calibration tools only** | Off by default; good for later. |
| Beginner guide (Help → Guide) | **Keep, after fixing B5** | Good content, plain language. |
| Warnings (scale ≠ 1, mirrored, not verified, display changed) | **Keep** | These are what make the app trustworthy. |

---

## E. Things that are good (keep exactly as is)

- **True scale is right.** At the default density, 1 in = 48 px and 10 cm = 189 px, on both the tiled and the copy-shop file, at page and tile joins (`shots/12-zoomout.png`, `20-a0-opened.png`).
- **Tile assembly is excellent.** "Guess grid" read A1–C2, ignored the cover page by itself, and set the range to 2–7. "Auto-detect overlap" found the printed border on 6 of 6 pages, set a 25 mm overlap and trimmed margins. The "page joins" check reported "Lines continue across all 4 measured joins" (`shots/39-stitch-no-range-zoomout.png`). That is better than most paid tools.
- **Size layers and "My size".** Optional content layers were listed by name, and "My size" boldly highlights one size and ghosts the others, remembered per file (`shots/15-mysize-10.png`). Keep the note "Hidden styles may include grainlines, notches…".
- **The calibration guide's content.** Mount, display, focus target, keystone rectangle, mat size, drag corners, ruler check (`shots/03-guide-step2..7.png`). The projector advice is right for real hardware: turn off auto-keystone and eco modes, use native resolution, prefer extend over mirror, set 100 % OS scaling, go full screen first. It needs only the orientation check (B2).
- **Display-change protection.** Reopening at a different window size gives a clear "not true scale" card, a red badge and a projected "Display changed: not true scale" (`shots/28-nextday-smaller-window.png`).
- **Test kit.** The 4 in or 10 cm square with diagonals, full-length rulers and "edge check", draggable, plus "Mark as verified" (`shots/37-testkit.png`).
- **Lock (K).** Verified: with lock on, a mouse drag, an arrow nudge and R did not move the pattern. Unlocking needs two presses. Remote and voice also refuse to move a locked pattern.
- **Next day.** Reload restores the file, stitching, layers, My size, position and theme, and says so. Undo covers moves.
- **Scale safety in imports.** The scale check found the "1 in" test square and stored zero error. Corrections are never applied automatically. Thickness compensation is off by default.
- **Privacy.** No analytics and no external requests (the e2e checks this). Everything is local.

---

## F. First evening guide (print and put with the gift)

> **Your pattern projector: the first evening**
>
> **What you need besides the projector**
> - A sturdy way to hold it above the table, pointing straight down: a ceiling mount, a boom-arm stand (camera tripod with an arm), or a shelf bracket. Wobbly = patterns drift.
> - A gridded cutting mat (24 × 36 in or bigger), or a folding gridded cardboard cutting board.
> - A long ruler or tape measure, and a 6 × 24 in quilting ruler if you have one.
> - Your laptop, an HDMI cable long enough to reach (plus a USB-C adapter if your laptop needs one), an extension lead, and a plain **wireless mouse** (much easier than the trackpad from the table).
> - Pattern weights (tins work), and a dim room.
>
> **1. Set up the projector (15 min).** Point it straight down at the middle of your mat, as high as the image stays sharp. In the projector's own menu, turn **off** auto-keystone, eco/auto-brightness and any "smart" picture mode. Plug in the laptop and set the screens to **Extend** (Windows: Win+P → Extend. Mac: System Settings → Displays → turn off mirroring).
>
> **2. Open the app.** In Chrome, open the bookmark **Pattern Projector** (*[gift-giver: write the URL here]*). Drag the window onto the projector's screen and press the **full screen** button (the four corners, top left).
>
> **3. Calibrate (10 min).** Follow the on-screen guide. Don't skip it.
> - On the focus screen, check that the writing on the table **reads normally, not backwards**. If it's backwards or upside down, change the projector's mode (Front / Rear / Ceiling) until it reads right.
> - Enter the size of the biggest rectangle on your mat that the light covers, for example 36 × 24 in.
> - Drag each corner of the grid onto that rectangle's corners, **watching the table, not the laptop**. Arrow keys move a corner a tiny bit.
>
> **4. Check the size: never skip this.** Press **T**. Lay your ruler on the projected square: it must be exactly 4 in on every side. Check the long ruler near the far corners too. If anything is off by more than 1/16 in, press **Calibrate** and drag the corners again. When it's right, click the orange badge at the top and press **Mark as verified**.
>
> **5. Project a pattern.**
> - Press **Open** and choose the PDF. Print-at-home pattern with many pages? Open the **Stitch** menu (top of the left strip) and press **Guess grid** → Apply, then **Auto-detect overlap** → Apply. Look at a seam that crosses a page join: the line must be continuous.
> - Find the pattern's printed test square and measure it on the table.
> - **Layers** menu: tick only your size.
> - Press **I** to switch to bright lines on black; it's much easier on the eyes.
> - Drag the pattern onto your fabric, then press **K** to lock it before you cut.
>
> **If something looks off**
> - Lines don't meet at a page join → Stitch menu, Auto-detect overlap again.
> - Anything says "not true scale" or the badge turns red → press full screen, or recalibrate. Don't cut until the test square measures right.
> - You pressed something and the pattern looks odd → **Ctrl+Z** undoes it. **C** re-centres. **M** or **Z** toggles magnify / zoom out, and you must never cut while either is on.
> - Bumped the table or projector → re-check with **T** before cutting.
>
> Your work is saved on this laptop automatically, and the app reopens where you left off. Clearing the browser's data erases it.

---

## G. Can't be checked without hardware

| Unknown | Quickest check on the day |
| --- | --- |
| Real calibration accuracy with her projector, mount and mat (keystone, lens distortion, table flatness) | Test kit **T** → edge check (4 corners + centre). Every square should be 4 in ± 1/32 in. If the corners are fine but the centre is off, try Calibration tools → 3x3 refined grid. |
| Image orientation (mirror / ceiling mode) | Focus step: text must read normally. Cut a paper "L" shape and compare. |
| Whether full screen holds on her OS and projector, including the installed PWA's `display: fullscreen` mode, which may or may not count as full screen to the display checks | After calibrating, close and reopen the app. If a "display changed" card appears, press full screen and re-check with T. |
| Brightness and contrast on her fabric | Try themes with I, and Display style → fabric contrast helper on dark and on printed fabric. |
| Drift over an evening (tripod sag, warm projector) | Put a pin or a small tape cross at one projected crosshair. After an hour, check it still lines up (or use Calibration tools → reference marks / drift check, D). |
| Gamepad, foot pedal or presenter clicker | Before connecting any, turn the gamepad option off in Controls. Connect, press each button once, and watch that the pattern doesn't creep. |
| Phone remote (WebRTC on her home Wi-Fi) | Hidden for the gift. If tried later, pair once and press "Nudge". It fails on guest or isolated Wi-Fi. |
| Voice, camera calibration, camera drift and table buttons, multi-projector | Hidden for the gift. Each needs its own evening with the device. |
| Persistence after a crash or power-off | During testing, settings written seconds before a hard kill of the browser were lost: the stitch overlap reverted and the tiles showed 1 in gaps. That was a test-harness kill, but the lesson for the day is that after any crash, look at a page join before cutting. |
| Large real-world PDFs (many layers, embedded raster tiles, 40+ pages) and copy-shop A0 files from designers | Open her actual first pattern on the laptop before the evening, and check the stitching and the printed test square. |
