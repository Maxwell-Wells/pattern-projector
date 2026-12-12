# Accessibility

This page records the accessibility audit of the computer-side UI (header,
side menus, dropdowns, line menu, dialogs) and the comfort features for
ACC-03 (seated / limited reach), ACC-04 (screen reader and keyboard) and
ACC-05 (fatigue-aware design).

The projection itself is a visual tool for cutting and cannot be made
non-visual. The goal is that everything around it can be operated with a
keyboard and a screen reader, and that the app is comfortable for people who
tire easily or cannot reach across the table.

## How the audit was done

1. **Automated:** `@axe-core/playwright` is not installed, so `axe-core` 4.7
   (already in `node_modules` as a transitive dependency) was injected into the
   page with Playwright's `page.addScriptTag`. It was run in three states:
   calibrating, with the accessibility dialog open, and projecting a PDF.
2. **Manual:** keyboard-only walk-through with Playwright and Chromium, and a
   read of every component against the checklist below.

### axe-core results

| State                | Before         | After                       |
| -------------------- | -------------- | --------------------------- |
| Calibrating          | (not recorded) | `meta-viewport` (see below) |
| Settings dialog open | n/a            | `meta-viewport`             |
| Projecting a PDF     | (not recorded) | `meta-viewport`             |

A `duplicate-id` violation (an `id="path1"` inside the flip icon, rendered
twice) was found and fixed.

**Known, deliberate exception: `meta-viewport`.** The layout sets
`maximum-scale=1, user-scalable=no`. Pinch zoom would scale the projected
pattern and silently break calibration, which the project treats as
unacceptable ("never rescale silently"). Users who need larger controls can
use the **Larger buttons and touch targets** setting and the operating
system's screen magnifier on the laptop screen.

## Checklist (ACC-04)

| Item                               | Status         | Notes                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| ---------------------------------- | -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Accessible names on icon buttons   | Done           | `IconButton` takes `ariaLabel`. Every header, side-menu, line-menu and dropdown button now has one. Previously many had only a tooltip, with a label on the inner SVG; some were wrong (the full-screen button announced the opposite action) or untranslated ("layers", "increment").                                                                                                                                                                   |
| Toggle state                       | Done           | `aria-pressed` on magnify, zoom out, line tool and move pad. `aria-expanded` on the side-menu buttons, show/hide menu and dropdown triggers. `IconButton` used to drop `aria-*` props silently; it now forwards them.                                                                                                                                                                                                                                    |
| Dropdowns: roles                   | Done           | WAI-ARIA menu button pattern. Trigger has `aria-haspopup="menu"`, `aria-expanded` and `aria-controls`. Items are `menuitemradio` (line weight, language) or `menuitemcheckbox` (overlay options) with `aria-checked`. Disabled overlay options use `aria-disabled` and are skipped.                                                                                                                                                                      |
| Dropdowns: keyboard                | Done           | ArrowDown/ArrowUp on the trigger opens the menu on the first or last item. Arrows, Home and End move between items. Space or Enter selects. Escape closes and returns focus to the trigger. Tab closes. Arrow keys inside a menu no longer move the pattern.                                                                                                                                                                                             |
| Side menus (layers, stitch, scale) | Done           | Native checkboxes, selects and inputs. The rail buttons now come in visual order in the tab order (the DOM used to be reversed). The layer list is a real `<ul>`. The stepper +/- buttons only reacted to pointer events; they now work with Enter and Space and are labelled "Decrease" and "Increase".                                                                                                                                                 |
| Line menu                          | Done           | `role="toolbar"` with a label. Its buttons were defined as a component inside the render function, so they re-mounted on every render and keyboard focus was lost after each press. They are now stable. The menu is portalled after the header and side menu so it comes after them in the tab order. Limitation: drawing a new line needs a pointer. Existing lines can be reached with L (selects the first line) and then the previous/next buttons. |
| Modals: focus management           | Done           | `Modal` moves focus into the dialog, traps Tab and Shift+Tab, closes on Escape (every dialog now passes `onClose`) and returns focus to the element that opened it. `aria-labelledby` used a fixed `id="modal-title"` shared by up to six dialogs in the DOM; each dialog now has a unique id. The SVG DPI question closes on Escape and keeps the suggested DPI for this session without saving it.                                                     |
| Visible focus                      | Done           | A 3 px `:focus-visible` outline (blue-700 on light, blue-300 on dark) on every control, including menu items. It shows only for keyboard focus, so mouse use looks unchanged. The old `focus:ring-blue-300` ring was about 1.6:1 against white. Tooltips also show on keyboard focus.                                                                                                                                                                    |
| No keyboard traps                  | Done           | During calibration, Tab cycles calibration corners and used to swallow every Tab press. Now Escape (anywhere) releases corner selection so Tab moves through the controls, and Enter or Space on the grid takes corner control back. The grid has `role="application"` and a label explaining this.                                                                                                                                                      |
| Shortcuts vs typing                | Done           | H, V, C, R, L, M, Z and the arrow keys are ignored while focus is in an input, select or textarea, inside a menu or inside a dialog. Before, typing "c" in a field recentred the pattern, and arrow keys in the unit select moved it.                                                                                                                                                                                                                    |
| Logical tab order                  | Done           | Header (left tools, calibration fields, projection tools, Open, Project/Calibrate, info, mail, accessibility), then the side menu, then the line menu. The pattern area left the tab order: arrow keys move it from anywhere. The overlay canvas is no longer a stray tab stop. Off-screen controls (the hidden header, the off-screen "show menu" button) are `visibility: hidden` so they can't be focused.                                            |
| Live announcements                 | Done           | A polite `role="status"` region announces when a file starts opening, finishes loading or fails, when a line is added (with its length and angle) or deleted (with the count left), and when switching between calibrating and projecting. The calibration warning shown while projecting is `role="alert"`. The loading spinner has a label.                                                                                                            |
| Form labels                        | Done           | The width and height fields (visible labels "W:" and "H:") get full names. The unit select, the stitch-menu direction select and the line-count input now have labels.                                                                                                                                                                                                                                                                                   |
| Language attributes                | Done           | `<html lang>` was already set from the locale. Language-switcher options now carry their own `lang` so each language name is pronounced correctly.                                                                                                                                                                                                                                                                                                       |
| Colour contrast of chrome          | Done / checked | Header and menu text: gray-700/900 on white, white on black, purple-700 on white (≥ 7:1), dark purple-500 on black (about 5.3:1). Input labels gray-500 on gray-50: about 4.6:1. Modal subtitles used gray-400 in dark theme on a white dialog (about 2.5:1) and are now gray-600. Disabled controls are exempt. The header is 60% opaque over the pattern, so lines can show through behind its icons; icons stay black or white.                       |

## Fatigue-aware design (ACC-05)

| Item                     | Status                  | Notes                                                                                                                                                                                                                                                                                               |
| ------------------------ | ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `prefers-reduced-motion` | Done                    | When the OS asks for reduced motion, all CSS transitions and animations are cut to effectively zero (menu slide, modal fade, spinner).                                                                                                                                                              |
| Manual "Reduce motion"   | Done                    | Same effect, set in the accessibility dialog. It also turns off the large white pop-up label that appears when the mouse hovers PDF text, which can flash on a dark projection.                                                                                                                     |
| No flashing              | Checked                 | There are no blinking or repeating animations. The only repeating animation is the loading spinner, which rotates and does not flash, and stops under reduce motion. Calibration and pattern changes never animate (the projection transform has no transition). No timers toggle anything visible. |
| Menu auto-hide time      | Done                    | Never, 4, 8 (default, as before), 15, 30 or 60 seconds. Any key press now also brings the menus back, so keyboard users can see where focus is.                                                                                                                                                     |
| Larger touch targets     | Done                    | Icon buttons at least 56 px, wider side rail, taller stepper buttons and inputs, taller menu items, and bigger checkboxes.                                                                                                                                                                          |
| Resume where I left off  | Verified, one gap fixed | See below.                                                                                                                                                                                                                                                                                          |

### "Resume where I left off": verification

Per file (keyed by file name):

| State                                           | Key                     | Restored?                                                                                                                                                                                                                       |
| ----------------------------------------------- | ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Visible layers                                  | `visibleLayers:<file>`  | Yes                                                                                                                                                                                                                             |
| Stitch settings (pages, columns/rows, overlaps) | `stitchSettings:<file>` | Yes                                                                                                                                                                                                                             |
| Line weight                                     | `lineThickness:<file>`  | Yes                                                                                                                                                                                                                             |
| SVG DPI                                         | `svgDpi:<file>`         | Yes                                                                                                                                                                                                                             |
| **Pattern position (move/rotate/flip)**         | `localTransform:<file>` | **Was written but never read.** Fixed: it is now restored when the file is reopened, and automatic centring is skipped when a saved position exists. Temporary zoomed-out and magnified transforms are no longer saved over it. |

Global: calibration corners (`points`), grid size, unit, theme, overlays and
move-pad visibility (`canvasSettings`), calibration context, and the new
`accessibilitySettings`.

Remaining gaps (not fixed here):

- **Measurement lines are not saved.** They are lost on reload or when another
  file is opened. Saving lines is being handled on a separate branch.
- **The file itself must be chosen again** after a reload. Browsers don't let a
  page reopen a local file without the user picking it, except through the
  File System Access API or the PWA "Open with" launch queue, which already
  works.
- **Pattern scale is reset to 1.00** on every open. This is arguably correct
  (never rescale silently) but means a deliberate scale must be set again.
- Open side menu, zoom/magnify and line-tool mode are not restored. This is
  intentional: the app opens in the safe, true-scale view.

## Seated / limited-reach mode (ACC-03)

In the accessibility dialog, **Use a reachable working zone** defines a band
along one edge of the calibration grid (bottom, top, left or right), with a
depth set in the current unit (default 60 cm). Edges are named in
calibration-grid space, so pick the edge of the grid that is nearest to where
you sit.

- **Center and Reset (C)**, the line tool's **Align to center** and
  **previous/next line**, rotate and flip (which pivot about the centre), the
  automatic centring of a newly opened single page, and the zoom-out
  click-to-zoom-in target all use the centre of the zone instead of the
  centre of the table.
- An optional faint dashed outline of the zone is drawn on the projection in
  the theme colour. It is hidden when overlays are disabled, zoomed out or
  magnifying.
- Changing the setting never moves the pattern; only the actions above do.
- If the zone is deeper than the grid, it covers the whole grid and the
  behaviour is the same as without it.
- Geometry is in `app/_lib/reach-zone.ts` with unit tests in
  `app/_lib/reach-zone.spec.ts`.

Not done: on-table controls (projected buttons) placed inside the zone.
There are no on-table controls in this version to move.

## Settings storage

`localStorage["accessibilitySettings"]`:

```json
{
  "reduceMotion": false,
  "menuAutoHideSeconds": 8,
  "largeTargets": false,
  "reach": {
    "enabled": false,
    "edge": "bottom",
    "depthCm": 60,
    "showGuide": true
  }
}
```

Invalid or missing values fall back to these defaults
(`app/_lib/accessibility-settings.ts`).
