# Keyboard shortcuts

Every shortcut is listed in `app/_lib/shortcuts.ts`, the central registry. `app/_lib/shortcuts.spec.ts` fails if two shortcuts share a key in modes that can be active at the same time.

Rules that apply to all shortcuts:

- Shortcuts never fire while you type in a text field, or while focus is in a menu or a dialog.
- Ctrl/Cmd/Alt chords are left to the browser, except undo and redo.
- Shift+letter is a separate shortcut from the plain letter. For example, H flips the whole pattern and Shift+H flips only the selected piece.
- **K is always the lock.** It is a safety feature: while locked, keys and remotes that would move the pattern are refused.

## Table controls (remappable)

Open the controls panel (keyboard button in the header) to choose a preset or remap any of these. The defaults are below. Numpad bindings are also on by default. Gamepads (and USB pedals that appear as gamepads) are ignored until you bind a gamepad button or choose the gamepad preset in the controls panel, or tick "Use game controllers" there; an input that is already held when listening starts is ignored until released.

| Key                 | Action                                                                 |
| ------------------- | ---------------------------------------------------------------------- |
| Page Down / Page Up | Next / previous (see routing below)                                    |
| B or .              | Mark cut (see routing)                                                 |
| U                   | Undo cut (see routing)                                                 |
| Arrow keys          | Nudge the selected piece, or the whole pattern if no piece is selected |
| Shift+arrow keys    | Large nudge                                                            |
| H / V               | Flip the pattern horizontally / vertically                             |
| R                   | Rotate the pattern 90°                                                 |
| C                   | Recentre the pattern                                                   |
| M / Z               | Magnify / zoom out (do nothing while multi-projector tiling is on)     |
| L                   | Line tool on/off                                                       |
| F                   | Flip along the selected line                                           |
| I                   | Invert colours (next theme)                                            |
| G                   | Grid on/off                                                            |
| O                   | All overlays on/off                                                    |
| S                   | Status strip on/off                                                    |
| K, F5               | Lock / unlock                                                          |

### Routing: one set of keys for whatever you are working on

A presenter clicker, a foot pedal, the numpad (9/3/.), a gamepad (LB/RB/B) and Page Up/Down all send the same "next / previous / mark cut" actions. These act on the thing you are working on:

| Action          | Projecting a fabric layout | Pattern pieces exist                  | Otherwise                  |
| --------------- | -------------------------- | ------------------------------------- | -------------------------- |
| Next / previous | Next / previous section    | Next / previous piece (cutting order) | Next / previous line       |
| Mark cut (B, .) | (nothing)                  | Mark the selected piece cut           | Mark the selected line cut |
| Undo cut (U)    | (nothing)                  | Undo the selected piece's last cut    | Restore the last cut line  |
| Nudge (arrows)  | Move the pattern           | Move the selected piece               | Move the pattern           |

Pieces only take over while piece interaction is enabled. For example, the line tool (L) gives these keys back to lines.

The **presenter** preset also uses ←/→ for previous/next and Esc for lock. The **pedal** presets use ←/→ and Page Up/Down, and the 3-pedal preset adds ↓, Enter or B for mark cut. With these presets, nudging moves to Shift+arrows.

**Drawing tools come first.** While a drawing interaction is in progress (a piece outline or lasso, a marking tool, a niche-mode tool), it owns Escape, Enter, Backspace and Delete, and the table controls ignore those keys. So the presenter's Esc cancels the outline instead of locking, and the 3-pedal Enter closes the outline instead of marking a cut. The other preset keys (↓ or B for mark cut, F5 for lock) keep working. The registry test checks every preset, including this rule (`app/_lib/drawing-claim.ts`).

## Pattern pieces

| Key               | Action                                                  |
| ----------------- | ------------------------------------------------------- |
| N / P             | Next / previous piece                                   |
| X                 | Mark a copy of the selected piece cut                   |
| Shift+F           | Focus mode on/off                                       |
| [ / ]             | Rotate the selected piece                               |
| Shift+H / Shift+V | Flip the selected piece                                 |
| A                 | Align the selected piece's grainline                    |
| Escape            | Cancel the tool, then leave focus mode, then deselect   |
| Enter / Backspace | Close the outline / remove the last point while drawing |

## Marking

| Key                | Action                                          |
| ------------------ | ----------------------------------------------- |
| Shift+M            | Marking mode on/off                             |
| Y                  | Tick the current marking off and go to the next |
| J                  | Previous marking                                |
| W                  | Wrong-side view on/off                          |
| Escape / Backspace | Cancel the marking tool / remove its last point |

## Calibration and checks

| Key        | Action                                       |
| ---------- | -------------------------------------------- |
| Tab        | Next calibration corner (while calibrating)  |
| Arrow keys | Move the selected corner (while calibrating) |
| Escape     | Deselect the corner                          |
| D          | Drift check on/off                           |
| T          | Test kit overlay on/off (while projecting)   |

## Other

| Key                                  | Action                                                    |
| ------------------------------------ | --------------------------------------------------------- |
| Ctrl+Z / Ctrl+Shift+Z, Ctrl+Y        | Undo / redo pattern moves and line changes                |
| Arrows, Shift+arrows, Delete, Escape | Layout planner: move / take off the selected piece, close |
| Enter, Backspace, Escape             | Niche-mode tools: finish, remove last point, cancel       |

## Changes made when the features were combined

| Before                                          | After                                             | Why                                            |
| ----------------------------------------------- | ------------------------------------------------- | ---------------------------------------------- |
| K: tick marking (marking)                       | Y                                                 | K stays lock                                   |
| F: piece focus (piece-model)                    | Shift+F                                           | F is flip along line (table controls)          |
| G: align piece grain (piece-model)              | A                                                 | G is grid (table controls)                     |
| B: previous piece (piece-model)                 | P (B is mark cut, as a clicker sends it)          | B / . are the clicker's mark-cut keys          |
| Page Up/Down: piece next/previous (own handler) | Table-control next/previous, routed to pieces     | One handler per key, remappable                |
| U: undo piece cut (own handler)                 | Table-control undo cut, routed to pieces          | One handler per key                            |
| Arrows: piece nudge (own handler)               | Table-control nudge, routed to the selected piece | Works with every preset and the gamepad        |
| , / . : layout section (layout)                 | Page Up / Page Down (routed)                      | . is the clicker's mark-cut key                |
| Shift+letter fired the plain-letter control too | Shift+letter is its own key                       | Shift+H flipped both the piece and the pattern |
