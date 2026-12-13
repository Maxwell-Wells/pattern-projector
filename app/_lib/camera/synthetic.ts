import { Point } from "@/_lib/point";
import { Gray, makeGray } from "./gray";
import { Homography, applyH, invertH } from "./homography";
import { markerCells } from "./markers";

/**
 * Synthetic scene rendering used by the unit tests (and handy for debugging):
 * renders printed markers and projected dots as the camera would see them
 * through a known homography.
 */

export interface PlacedMarker {
  id: number;
  /** Top-left of the marker's outer square in table mm. */
  x: number;
  y: number;
  sizeMm: number;
  /** Clockwise quarter turns the physical marker was placed rotated by. */
  quarterTurns?: number;
}

function markerValue(
  m: PlacedMarker,
  tx: number,
  ty: number,
): number | null {
  // returns 0 (black) / 255 (white) inside the marker, null outside
  let u = (tx - m.x) / m.sizeMm;
  let v = (ty - m.y) / m.sizeMm;
  if (u < 0 || v < 0 || u >= 1 || v >= 1) return null;
  const k = ((m.quarterTurns ?? 0) % 4 + 4) % 4;
  // undo the placement rotation about the marker centre (clockwise k turns)
  for (let i = 0; i < k; i++) {
    const nu = v;
    const nv = 1 - u;
    u = nu;
    v = nv;
  }
  const c = Math.min(4, Math.floor(u * 5));
  const r = Math.min(4, Math.floor(v * 5));
  return markerCells(m.id)[r][c] ? 0 : 255;
}

/**
 * Renders the camera image of a white table with printed markers. `tableToImage`
 * maps table mm to image pixels. 3x3 supersampling for anti-aliased edges.
 */
export function renderMarkerScene(
  width: number,
  height: number,
  tableToImage: Homography,
  markers: PlacedMarker[],
  options: { background?: number; noise?: number; seed?: number } = {},
): Gray {
  const inv = invertH(tableToImage);
  const g = makeGray(width, height);
  const bg = options.background ?? 220;
  let seed = options.seed ?? 1;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
  const ss = 3;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let sum = 0;
      for (let sy = 0; sy < ss; sy++) {
        for (let sx = 0; sx < ss; sx++) {
          const p = applyH(inv, {
            x: x - 0.5 + (sx + 0.5) / ss,
            y: y - 0.5 + (sy + 0.5) / ss,
          });
          let val: number = bg;
          for (const m of markers) {
            const mv = markerValue(m, p.x, p.y);
            if (mv !== null) {
              val = mv === 0 ? 25 : bg;
              break;
            }
          }
          sum += val;
        }
      }
      g.data[y * width + x] =
        sum / (ss * ss) + (options.noise ? (rand() - 0.5) * options.noise : 0);
    }
  }
  return g;
}

/** Adds a soft round dot (Gaussian-ish disc) at image position c with radius r px. */
export function addDot(
  g: Gray,
  c: Point,
  radius: number,
  amplitude: number,
): void {
  const r = Math.ceil(radius * 2 + 2);
  for (let y = Math.max(0, Math.floor(c.y - r)); y <= Math.min(g.height - 1, Math.ceil(c.y + r)); y++) {
    for (let x = Math.max(0, Math.floor(c.x - r)); x <= Math.min(g.width - 1, Math.ceil(c.x + r)); x++) {
      const d = Math.hypot(x - c.x, y - c.y);
      // smooth edge over ~1.5 px
      const f = Math.min(1, Math.max(0, (radius + 0.75 - d) / 1.5));
      g.data[y * g.width + x] = Math.min(255, g.data[y * g.width + x] + amplitude * f);
    }
  }
}

export function cloneGray(g: Gray): Gray {
  return { width: g.width, height: g.height, data: new Float32Array(g.data) };
}
