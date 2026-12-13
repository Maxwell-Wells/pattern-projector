# Projects, labels and tracking

Builds on the piece layer (`docs/piece-model.md`, `usePieces()`). Everything is local: nothing is uploaded (D#25).

## Storage

| What                                                                        | Where                                                                             |
| --------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| Project records (`Project`, `parseProject`)                                 | IndexedDB `pattern-projector-projects`, store `projects`                          |
| Pattern files, instruction PDFs, photos, thumbnails                         | same database, store `blobs`                                                      |
| Pieces, stitch settings, line thickness, SVG dpi, transform, visible layers | unchanged per-file localStorage keys (`pieces:<name>` ...)                        |
| Chalk label settings, warning settings, dismissed warnings                  | `chalkLabelSettings`, `pieceWarningSettings`, `pieceWarningsDismissed:<fileName>` |

The app keys per-file state by file name, so project files get unique names (`name (2).pdf`). A version (`ProjectVersion`) snapshots `FileState` (pieces doc + the localStorage values above) per project file id. Restoring first saves the current state as a version, writes the old state back and reloads the page. To change the schema bump `PROJECT_VERSION` and add `PROJECT_MIGRATIONS[n]` in `app/_lib/projects/model.ts`.

## Pure modules (`app/_lib/projects`, all unit tested)

`model` (parse/migrate, versions, diff, search, notes), `transfer` (export/import with id remapping), `bundles`, `summary`, `chalk`, `warnings`, `references`, `recut`, `labels` (+ PDF with `@cantoo/pdf-lib`), labels use the app's shared QR encoder `app/_lib/qr.ts` (capped at version 10). Browser-only: `db`, `media`, `actions`.

## UI

- `/projects`: library page. `/projects/instructions?project=ID`: second-window instruction viewer (clicks select the piece in the projection window through a BroadcastChannel).
- `/calibrate?project=ID[&file=FILEID]` opens a project. Deep links: `&piece=ID` selects a piece (QR labels), `&recut=ID[&version=ID][&block=WxH]` starts a replacement-piece cut (block in mm). The URL parameter and data keep the name `recut`.
- `ProjectProvider` (`app/_hooks/use-project.tsx`) sits inside `PiecesProvider`; `ProjectPanel` is a side-menu panel.
- A replacement piece (UI name; `recut` in code and data) is a temporary piece copy with `recutOf` set. The original piece's cut marks are not changed. This is distinct from the costume-shop "Cut again" (niche modes), which resets the piece's own cut marks and counts it in `niche.cutAgainCount`. While one exists only it is drawn (the full page is hidden) and it is excluded from cutting summaries, bundles and labels.

## Limits

- "Fold piece away from the fold guide" (LRN-02) is skipped: the app has no fabric guides yet.
- Instruction highlighting matches within one PDF text item, so a name broken over two lines is missed.
- QR links only work on the device that holds the project.
- The replacement copy counts in the piece menu's progress while active.
