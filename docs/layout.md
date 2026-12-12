# Fabric layout

Layout mode builds on the piece model (`docs/piece-model.md`). It is opt-in: nothing changes until the user opens the layout planner or switches on **Project layout**.

## Where things live

| Path                           | What                                                                                                                                    |
| ------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------- |
| `app/_lib/layout/model.ts`     | Types: `FabricProfile`, `Flaw`, `LayoutInstance`, `MaterialLayout`, `LayoutDoc`, `PieceLayoutOptions`, `SavedLayout`; shrinkage factors |
| `app/_lib/layout/instances.ts` | Cut requirements → instances (pairs, fold, production), grain-locked orientation, nap lock, unfolding, fold/border snapping             |
| `app/_lib/layout/collision.ts` | Polygon overlap, distance, blade-gap clearance, flaws, canvas bounds                                                                    |
| `app/_lib/layout/nest.ts`      | Bottom-left fill with compaction over several piece orders                                                                              |
| `app/_lib/layout/plan.ts`      | Glue: geometry lookup, allowed orientations, `autoNest`, stats, match snapping                                                          |
| `app/_lib/layout/matching.ts`  | Repeat grid and phase (straight/half-drop, skew)                                                                                        |
| `app/_lib/layout/validate.ts`  | Pre-flight issues and status                                                                                                            |
| `app/_lib/layout/yardage.ts`   | Yardage per width, stash check                                                                                                          |
| `app/_lib/layout/leftover.ts`  | Leftover regions and largest rectangles                                                                                                 |
| `app/_lib/layout/quilting.ts`  | HST, QST, flying geese, strips and sub-cuts                                                                                             |
| `app/_lib/layout/sections.ts`  | Table-sized sections                                                                                                                    |
| `app/_lib/layout/storage.ts`   | Defensive parsing, saved-layout ranking                                                                                                 |
| `app/_hooks/use-layout.tsx`    | `LayoutProvider` / `useLayout()` (inside `PiecesProvider`)                                                                              |
| `app/_components/layout/*`     | Side panel, planner, canvas, fabric editor, projection                                                                                  |

## Fabric space

Pattern points (pt). x runs along the length of the fabric (lengthwise grain), y across the width from the near selvage (single layer) or from the fold (folded fabric, canvas width = width / 2). Flaws are stored in this canvas space, as marked on the fabric as laid out.

An instance maps piece-local pt to fabric pt with

```
translate(x, y) · scale(shrinkLength, shrinkWidth) · rotate(r) · scale(sizeScale) · mirror · translate(−anchor)
```

where `r` aligns the piece's grainline arrow with the fabric grain (plus 90° crosswise, 45° bias, the print skew when following the print, 180° when the fabric nap points the other way or the instance is turned). Pieces without a grainline keep their own rotation and are flagged (D#24). In the projection, fabric pt → layout px is `scale(96/72) · translate(−sectionStart, 0)`, inside the whole-page transform.

## Storage

- `layout:${fileName}`: `LayoutDoc` (settings, per-piece options, one layout per material key).
- `fabricProfiles`: the global fabric library.
- `savedLayouts:${fileName}`: named layouts (AFT-02).
- `layoutDiagram:${fileName}`: the cutting diagram underlay (best effort; large images may not fit).

Instances are matched to cut requirements by (piece, cut, copy). Removing a piece drops its instances.
