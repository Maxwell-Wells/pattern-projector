import {
  hasEverVerified,
  pointsMatchDefault,
  projectBlockReason,
} from "./projection-readiness";

const defaults = [
  { x: 384, y: 216 },
  { x: 1536, y: 216 },
  { x: 1536, y: 864 },
  { x: 384, y: 864 },
];
const dragged = [
  { x: 100, y: 80 },
  { x: 1800, y: 90 },
  { x: 1810, y: 1000 },
  { x: 95, y: 990 },
];

function storage(items: Record<string, string>) {
  return { getItem: (k: string) => items[k] ?? null };
}

describe("pointsMatchDefault", () => {
  it("matches the untouched grid, with a little tolerance", () => {
    expect(pointsMatchDefault(defaults, defaults)).toBe(true);
    expect(
      pointsMatchDefault(
        defaults.map((p) => ({ x: p.x + 1, y: p.y - 1.5 })),
        defaults,
      ),
    ).toBe(true);
  });
  it("doesn't match once a corner was dragged", () => {
    const moved = [...defaults];
    moved[2] = { x: 1540, y: 870 };
    expect(pointsMatchDefault(moved, defaults)).toBe(false);
    expect(pointsMatchDefault(dragged, defaults)).toBe(false);
  });
});

describe("hasEverVerified", () => {
  it("is false on a fresh install", () => {
    expect(hasEverVerified(storage({}))).toBe(false);
    expect(hasEverVerified(storage({ calibrationWizard: "skipped" }))).toBe(
      false,
    );
    expect(hasEverVerified(null)).toBe(false);
  });
  it("is true after the guide's ruler check or Mark as verified", () => {
    expect(hasEverVerified(storage({ calibrationWizard: "done" }))).toBe(true);
    expect(
      hasEverVerified(storage({ calibrationLastVerified: "1700000000000" })),
    ).toBe(true);
  });
});

describe("projectBlockReason", () => {
  it("blocks the default grid, even if something was verified before", () => {
    expect(
      projectBlockReason({
        points: defaults,
        defaultPoints: defaults,
        everVerified: true,
        acknowledged: false,
      }),
    ).toBe("notCalibrated");
  });
  it("blocks a dragged grid that was never checked", () => {
    expect(
      projectBlockReason({
        points: dragged,
        defaultPoints: defaults,
        everVerified: false,
        acknowledged: false,
      }),
    ).toBe("notVerified");
  });
  it("lets a checked calibration through", () => {
    expect(
      projectBlockReason({
        points: dragged,
        defaultPoints: defaults,
        everVerified: true,
        acknowledged: false,
      }),
    ).toBeNull();
  });
  it("lets 'Project anyway' through", () => {
    expect(
      projectBlockReason({
        points: defaults,
        defaultPoints: defaults,
        everVerified: false,
        acknowledged: true,
      }),
    ).toBeNull();
  });
});
