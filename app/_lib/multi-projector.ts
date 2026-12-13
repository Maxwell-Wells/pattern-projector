/**
 * Multi-projector tiling (CAL-09): pure region, blending and persistence logic.
 *
 * Model: every projector window shares one table coordinate frame, measured in
 * the configured unit (cm or in) with the origin at the top left of the table.
 * Each window calibrates its own four corners to a rectangular table region.
 * A window's calibration therefore maps region-local coordinates to its screen,
 * and the region offset turns that into a table-to-screen mapping.
 */
import { Point } from "@/_lib/point";
import { CM, IN, getPtDensity } from "@/_lib/unit";

export interface TableRegion {
  /** Left edge in table units. */
  x: number;
  /** Top edge in table units. */
  y: number;
  width: number;
  height: number;
}

/** A hint for the display a projector window should open on. */
export interface ScreenHint {
  label: string;
  left: number;
  top: number;
  width?: number;
  height?: number;
}

export interface ProjectorProfile {
  id: string;
  name: string;
  region: TableRegion;
  screen?: ScreenHint | null;
}

export enum BlendCurve {
  Linear = "linear",
  Smooth = "smooth",
}

export interface BlendSettings {
  enabled: boolean;
  curve: BlendCurve;
  /**
   * Display gamma used to turn the desired light ramp into pixel values.
   * 1 means no correction (the pixel values ramp linearly).
   */
  gamma: number;
}

export interface MultiProjectorConfig {
  enabled: boolean;
  /** Unit that region numbers are stored in. */
  unit: string;
  profiles: ProjectorProfile[];
  /** Profile used by the controller window (the one without a projector URL parameter). */
  controllerId: string;
  blend: BlendSettings;
  /** Spacing of the seam-check crosshair grid, in table units. */
  seamGridSpacing: number;
}

export const MULTI_PROJECTOR_CONFIG_KEY = "multiProjector";
export const PROJECTOR_URL_PARAM = "projector";
export const MIN_GAMMA = 1;
export const MAX_GAMMA = 3;

export function getDefaultBlendSettings(): BlendSettings {
  return { enabled: true, curve: BlendCurve.Linear, gamma: 2.2 };
}

export function defaultOverlap(unit: string): number {
  return unit === CM ? 10 : 4;
}

export function defaultSeamGridSpacing(unit: string): number {
  return unit === CM ? 5 : 2;
}

export function projectorName(index: number): string {
  // A, B, ..., Z, AA, AB ...
  let n = index;
  let name = "";
  do {
    name = String.fromCharCode(65 + (n % 26)) + name;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);
  return name;
}

export function newProfileId(existing: ProjectorProfile[]): string {
  const ids = new Set(existing.map((p) => p.id));
  for (let i = 0; ; i++) {
    const id = `p${i + 1}`;
    if (!ids.has(id)) return id;
  }
}

/**
 * Builds a new configuration for a table whose first projector keeps the
 * current single-projector calibration size, so enabling tiling does not move
 * anything that is already projected.
 */
export function createMultiProjectorConfig(
  unit: string,
  width: number,
  height: number,
): MultiProjectorConfig {
  const first: ProjectorProfile = {
    id: "p1",
    name: projectorName(0),
    region: { x: 0, y: 0, width, height },
  };
  return {
    enabled: true,
    unit,
    profiles: [first],
    controllerId: first.id,
    blend: getDefaultBlendSettings(),
    seamGridSpacing: defaultSeamGridSpacing(unit),
  };
}

/**
 * Suggests a region for a new projector: to the right of the right-most
 * region, the same size, and overlapping it by the default overlap.
 */
export function suggestNextRegion(
  profiles: ProjectorProfile[],
  unit: string,
): TableRegion {
  if (profiles.length === 0) {
    return { x: 0, y: 0, width: unit === CM ? 90 : 36, height: 60 };
  }
  const rightMost = profiles.reduce((a, b) =>
    b.region.x + b.region.width > a.region.x + a.region.width ? b : a,
  );
  const r = rightMost.region;
  const overlap = Math.min(defaultOverlap(unit), r.width / 2);
  return {
    x: roundTo(r.x + r.width - overlap, 2),
    y: r.y,
    width: r.width,
    height: r.height,
  };
}

export function addProjector(
  config: MultiProjectorConfig,
): MultiProjectorConfig {
  const profile: ProjectorProfile = {
    id: newProfileId(config.profiles),
    name: nextName(config.profiles),
    region: suggestNextRegion(config.profiles, config.unit),
  };
  return { ...config, profiles: [...config.profiles, profile] };
}

function nextName(profiles: ProjectorProfile[]): string {
  const names = new Set(profiles.map((p) => p.name));
  for (let i = 0; ; i++) {
    const name = projectorName(i);
    if (!names.has(name)) return name;
  }
}

export function removeProjector(
  config: MultiProjectorConfig,
  id: string,
): MultiProjectorConfig {
  if (id === config.controllerId) {
    return config; // The controller's own region can't be removed.
  }
  return { ...config, profiles: config.profiles.filter((p) => p.id !== id) };
}

export function updateRegion(
  config: MultiProjectorConfig,
  id: string,
  region: Partial<TableRegion>,
): MultiProjectorConfig {
  return {
    ...config,
    profiles: config.profiles.map((p) =>
      p.id === id ? { ...p, region: { ...p.region, ...region } } : p,
    ),
  };
}

export function updateProfile(
  config: MultiProjectorConfig,
  id: string,
  patch: Partial<Omit<ProjectorProfile, "id">>,
): MultiProjectorConfig {
  return {
    ...config,
    profiles: config.profiles.map((p) =>
      p.id === id ? { ...p, ...patch } : p,
    ),
  };
}

export function findProfile(
  config: MultiProjectorConfig | null,
  id: string | null,
): ProjectorProfile | null {
  if (!config || id === null) return null;
  return config.profiles.find((p) => p.id === id) ?? null;
}

export function isValidRegion(r: TableRegion): boolean {
  return (
    [r.x, r.y, r.width, r.height].every((n) => Number.isFinite(n)) &&
    r.width > 0 &&
    r.height > 0
  );
}

/**
 * Converts region numbers between cm and in so the physical regions stay put
 * when the unit changes.
 */
export function convertConfigUnit(
  config: MultiProjectorConfig,
  unit: string,
): MultiProjectorConfig {
  if (unit === config.unit) return config;
  const f = unitFactor(config.unit, unit);
  const c = (n: number) => roundTo(n * f, 3);
  return {
    ...config,
    unit,
    seamGridSpacing: defaultSeamGridSpacing(unit),
    profiles: config.profiles.map((p) => ({
      ...p,
      region: {
        x: c(p.region.x),
        y: c(p.region.y),
        width: c(p.region.width),
        height: c(p.region.height),
      },
    })),
  };
}

function unitFactor(from: string, to: string): number {
  if (from === to) return 1;
  if (from === IN && to === CM) return 2.54;
  if (from === CM && to === IN) return 1 / 2.54;
  return 1;
}

export function roundTo(n: number, digits: number): number {
  const f = 10 ** digits;
  return Math.round(n * f) / f + 0; // + 0 turns -0 into 0
}

// REGION GEOMETRY

export function regionContains(r: TableRegion, p: Point): boolean {
  return (
    p.x >= r.x && p.x <= r.x + r.width && p.y >= r.y && p.y <= r.y + r.height
  );
}

/** The intersection of two regions, or null if they don't overlap. */
export function overlapRegion(
  a: TableRegion,
  b: TableRegion,
): TableRegion | null {
  const x0 = Math.max(a.x, b.x);
  const y0 = Math.max(a.y, b.y);
  const x1 = Math.min(a.x + a.width, b.x + b.width);
  const y1 = Math.min(a.y + a.height, b.y + b.height);
  if (x1 <= x0 || y1 <= y0) return null;
  return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
}

export interface RegionOverlap {
  a: string;
  b: string;
  region: TableRegion;
}

export function allOverlaps(profiles: ProjectorProfile[]): RegionOverlap[] {
  const result: RegionOverlap[] = [];
  for (let i = 0; i < profiles.length; i++) {
    for (let j = i + 1; j < profiles.length; j++) {
      const o = overlapRegion(profiles[i].region, profiles[j].region);
      if (o) result.push({ a: profiles[i].id, b: profiles[j].id, region: o });
    }
  }
  return result;
}

/**
 * Finds pairs of regions that touch or nearly touch without overlapping. A gap
 * leaves an unlit strip on the table; an exact butt joint leaves no room for
 * blending, so both are worth a warning.
 */
export function regionGaps(
  profiles: ProjectorProfile[],
): { a: string; b: string; gap: number }[] {
  const result: { a: string; b: string; gap: number }[] = [];
  for (let i = 0; i < profiles.length; i++) {
    for (let j = i + 1; j < profiles.length; j++) {
      const a = profiles[i].region;
      const b = profiles[j].region;
      if (overlapRegion(a, b)) continue;
      const dx = Math.max(b.x - (a.x + a.width), a.x - (b.x + b.width), 0);
      const dy = Math.max(b.y - (a.y + a.height), a.y - (b.y + b.height), 0);
      // Only report neighbours: they share a span along the other axis.
      const shareY =
        Math.min(a.y + a.height, b.y + b.height) > Math.max(a.y, b.y);
      const shareX =
        Math.min(a.x + a.width, b.x + b.width) > Math.max(a.x, b.x);
      if ((shareY && dy === 0) || (shareX && dx === 0)) {
        result.push({ a: profiles[i].id, b: profiles[j].id, gap: dx + dy });
      }
    }
  }
  return result;
}

/** Bounding box of all regions: the covered table area. */
export function tableBounds(regions: TableRegion[]): TableRegion {
  if (regions.length === 0) return { x: 0, y: 0, width: 0, height: 0 };
  const x0 = Math.min(...regions.map((r) => r.x));
  const y0 = Math.min(...regions.map((r) => r.y));
  const x1 = Math.max(...regions.map((r) => r.x + r.width));
  const y1 = Math.max(...regions.map((r) => r.y + r.height));
  return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
}

export function regionCenter(r: TableRegion): Point {
  return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
}

/** Squared distance from a point to a region (0 inside). */
function sqrDistToRegion(r: TableRegion, p: Point): number {
  const dx = Math.max(r.x - p.x, 0, p.x - (r.x + r.width));
  const dy = Math.max(r.y - p.y, 0, p.y - (r.y + r.height));
  return dx * dx + dy * dy;
}

// BLENDING

/**
 * Unnormalised contribution of a region at p: the product of the distances to
 * the nearest edge along each axis, zero outside. Products of per-axis
 * distances keep the ramp purely horizontal for side-by-side projectors (the
 * vertical terms cancel when the regions have the same height).
 */
function regionInfluence(r: TableRegion, p: Point): number {
  const dx = Math.min(p.x - r.x, r.x + r.width - p.x);
  const dy = Math.min(p.y - r.y, r.y + r.height - p.y);
  if (dx <= 0 || dy <= 0) return 0;
  return dx * dy;
}

/**
 * The share of light that the projector for regions[self] should contribute at
 * table point p. Shares of all projectors add up to 1 everywhere:
 * - inside one region only: 1 for that projector, 0 for the others;
 * - in an overlap: a ramp that falls to 0 at each region's own edge;
 * - outside all regions: 1 for the nearest region (so there is never double
 *   light), 0 for the others.
 */
export function blendWeight(
  p: Point,
  regions: TableRegion[],
  self: number,
): number {
  if (self < 0 || self >= regions.length) return 0;
  let sum = 0;
  let own = 0;
  for (let i = 0; i < regions.length; i++) {
    const f = regionInfluence(regions[i], p);
    sum += f;
    if (i === self) own = f;
  }
  if (sum > 0) return own / sum;

  // On an edge or outside every region: the nearest region owns the point.
  let best = 0;
  let bestDist = Infinity;
  for (let i = 0; i < regions.length; i++) {
    const d = sqrDistToRegion(regions[i], p);
    if (d < bestDist - 1e-12) {
      bestDist = d;
      best = i;
    }
  }
  return best === self ? 1 : 0;
}

/** Applies the ramp shape. Both curves keep complementary shares summing to 1. */
export function shapeWeight(w: number, curve: BlendCurve): number {
  const t = Math.min(1, Math.max(0, w));
  if (curve === BlendCurve.Smooth) {
    return t * t * (3 - 2 * t);
  }
  return t;
}

/**
 * Converts a light share (0-1) into a pixel multiplier for a display with the
 * given gamma: emitted light ~ pixel^gamma, so pixel = share^(1/gamma).
 */
export function lightToPixel(share: number, gamma: number): number {
  const t = Math.min(1, Math.max(0, share));
  const g = clampGamma(gamma);
  if (t === 0) return 0;
  return Math.pow(t, 1 / g);
}

export function clampGamma(gamma: number): number {
  if (!Number.isFinite(gamma)) return 1;
  return Math.min(MAX_GAMMA, Math.max(MIN_GAMMA, gamma));
}

/**
 * Opacity of the black mask drawn over the projection at a point, so the
 * pixel values below are multiplied by (1 - alpha).
 */
export function blendMaskAlpha(
  p: Point,
  regions: TableRegion[],
  self: number,
  settings: BlendSettings,
): number {
  const share = shapeWeight(blendWeight(p, regions, self), settings.curve);
  return 1 - lightToPixel(share, settings.enabled ? settings.gamma : 1);
}

/**
 * Renders the mask as RGBA pixels (black with varying alpha) for a screen of
 * width x height, sampling every `step` screen pixels. screenToTable maps a
 * screen point to table units. With blending disabled, the mask still hides
 * light outside the window's own share (hard edge at the midline of each
 * overlap), so nothing is ever double-bright.
 */
export function renderBlendMask(
  width: number,
  height: number,
  step: number,
  screenToTable: (p: Point) => Point,
  regions: TableRegion[],
  self: number,
  settings: BlendSettings,
): { data: Uint8ClampedArray; width: number; height: number } {
  const w = Math.max(1, Math.ceil(width / step));
  const h = Math.max(1, Math.ceil(height / step));
  const data = new Uint8ClampedArray(w * h * 4);
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      const p = screenToTable({ x: (i + 0.5) * step, y: (j + 0.5) * step });
      let alpha: number;
      if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) {
        alpha = 1;
      } else if (settings.enabled) {
        alpha = blendMaskAlpha(p, regions, self, settings);
      } else {
        alpha = blendWeight(p, regions, self) >= 0.5 ? 0 : 1;
      }
      const k = (j * w + i) * 4;
      data[k] = 0;
      data[k + 1] = 0;
      data[k + 2] = 0;
      data[k + 3] = Math.round(alpha * 255);
    }
  }
  return { data, width: w, height: h };
}

// SEAM CHECK

/**
 * Grid line positions (in table units) for the seam-check pattern, covering
 * the table bounds with lines every `spacing` units, aligned to the table
 * origin so every projector draws the same lines.
 */
export function seamGridPositions(
  bounds: TableRegion,
  spacing: number,
): { xs: number[]; ys: number[] } {
  const s = spacing > 0 ? spacing : 1;
  const range = (a: number, b: number) => {
    const out: number[] = [];
    const start = Math.ceil(a / s - 1e-9) * s;
    for (let v = start; v <= b + 1e-9; v += s) {
      out.push(roundTo(v, 6));
      if (out.length > 2000) break;
    }
    return out;
  };
  return {
    xs: range(bounds.x, bounds.x + bounds.width),
    ys: range(bounds.y, bounds.y + bounds.height),
  };
}

// PERSISTENCE

interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export function loadMultiProjectorConfig(
  storage: StorageLike,
): MultiProjectorConfig | null {
  const raw = storage.getItem(MULTI_PROJECTOR_CONFIG_KEY);
  if (raw === null) return null;
  try {
    return sanitizeConfig(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function saveMultiProjectorConfig(
  storage: StorageLike,
  config: MultiProjectorConfig,
) {
  storage.setItem(MULTI_PROJECTOR_CONFIG_KEY, JSON.stringify(config));
}

export function sanitizeConfig(value: unknown): MultiProjectorConfig | null {
  if (typeof value !== "object" || value === null) return null;
  const v = value as Partial<MultiProjectorConfig>;
  if (!Array.isArray(v.profiles)) return null;
  const unit = v.unit === CM ? CM : IN;
  const profiles = v.profiles
    .filter(
      (p): p is ProjectorProfile =>
        typeof p === "object" &&
        p !== null &&
        typeof p.id === "string" &&
        typeof p.name === "string" &&
        typeof p.region === "object" &&
        p.region !== null &&
        isValidRegion(p.region),
    )
    .map((p) => ({
      id: p.id,
      name: p.name,
      region: {
        x: p.region.x,
        y: p.region.y,
        width: p.region.width,
        height: p.region.height,
      },
      screen: p.screen ?? null,
    }));
  if (profiles.length === 0) return null;
  const controllerId =
    typeof v.controllerId === "string" &&
    profiles.some((p) => p.id === v.controllerId)
      ? v.controllerId
      : profiles[0].id;
  const blend = {
    ...getDefaultBlendSettings(),
    ...(typeof v.blend === "object" && v.blend !== null ? v.blend : {}),
  };
  if (!Object.values(BlendCurve).includes(blend.curve)) {
    blend.curve = BlendCurve.Linear;
  }
  blend.gamma = clampGamma(Number(blend.gamma));
  blend.enabled = Boolean(blend.enabled);
  return {
    enabled: Boolean(v.enabled),
    unit,
    profiles,
    controllerId,
    blend,
    seamGridSpacing:
      Number(v.seamGridSpacing) > 0
        ? Number(v.seamGridSpacing)
        : defaultSeamGridSpacing(unit),
  };
}

/** The projector id a window was opened for, from its URL query string. */
export function projectorIdFromSearch(search: string): string | null {
  const id = new URLSearchParams(search).get(PROJECTOR_URL_PARAM);
  return id && /^[\w-]{1,32}$/.test(id) ? id : null;
}

/**
 * Which profile a window uses: follower windows have it in their URL, the
 * controller uses config.controllerId. Null means single-projector mode.
 */
export function resolveWindowProfile(
  config: MultiProjectorConfig | null,
  search: string,
): { profileId: string; isController: boolean } | null {
  if (!config || !config.enabled) return null;
  const fromUrl = projectorIdFromSearch(search);
  if (fromUrl !== null) {
    return { profileId: fromUrl, isController: false };
  }
  return { profileId: config.controllerId, isController: true };
}

export function projectorWindowUrl(
  location: { origin: string; pathname: string },
  id: string,
): string {
  return `${location.origin}${location.pathname}?${PROJECTOR_URL_PARAM}=${encodeURIComponent(id)}`;
}

export function projectorWindowName(id: string): string {
  return `pattern-projector-${id}`;
}

// PER-WINDOW STORAGE KEYS

/** Offset of a region's top-left corner from the table origin, in CSS points. */
export function regionOffsetPt(region: TableRegion, unit: string): Point {
  const d = getPtDensity(unit);
  return { x: region.x * d, y: region.y * d };
}

/**
 * Storage key for per-window data (calibration points, calibration context).
 * With multi-projector off this is the unchanged single-projector key. Profile
 * p1 keeps the legacy key too, so enabling tiling keeps the existing
 * calibration for the first projector.
 */
export function scopedKey(
  base: string,
  scope: { profileId: string } | null,
): string {
  if (scope === null || scope.profileId === "p1") return base;
  return `${base}:mp:${scope.profileId}`;
}

/** The scope of the current window, read from localStorage and the URL. */
export function currentWindowScope(
  storage: StorageLike,
  search: string,
): { profileId: string; isController: boolean } | null {
  return resolveWindowProfile(loadMultiProjectorConfig(storage), search);
}

/** Client-only convenience: the key for this window's calibration points. */
export function pointsKey(): string {
  return browserScopedKey("points");
}

/** Client-only convenience: the key for this window's calibration context. */
export function calibrationContextKey(): string {
  return browserScopedKey("calibrationContext");
}

function browserScopedKey(base: string): string {
  if (typeof window === "undefined") return base;
  return scopedKey(
    base,
    currentWindowScope(window.localStorage, window.location.search),
  );
}
