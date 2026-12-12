import Matrix from "ml-matrix";
import {
  GUIDE_STEP_IDS,
  WarningInput,
  clampStep,
  degreesFromHorizontal,
  evaluateWarnings,
  isMirrored,
  parseGuidanceSettings,
  parseGuideProgress,
  visibleWarnings,
} from "@/_lib/guidance";

const base: WarningInput = {
  isCalibrating: false,
  hasFile: true,
  calibrationVerified: true,
  patternScale: 1,
  mirrored: false,
  lineThickness: 0,
  selectedLine: null,
  svgDpiAssumed: false,
  svgDpi: null,
};
const ids = (i: Partial<WarningInput>) =>
  evaluateWarnings({ ...base, ...i }).map((w) => w.id);

test("no warnings in the normal case", () => {
  expect(ids({})).toEqual([]);
});

test("each warning fires on its own", () => {
  expect(ids({ calibrationVerified: false })).toEqual(["calibrationUnverified"]);
  expect(ids({ patternScale: 1.1 })).toEqual(["scaleNotOne"]);
  expect(ids({ mirrored: true })).toEqual(["mirrored"]);
  expect(ids({ lineThickness: 6 })).toEqual(["thickLines"]);
  expect(ids({ svgDpiAssumed: true, svgDpi: 96 })).toEqual(["svgAssumedDpi"]);
});

test("grainline warns above 1 degree only", () => {
  const line = (deg: number): [any, any] => [
    { x: 0, y: 0 },
    { x: 100 * Math.cos((deg * Math.PI) / 180), y: 100 * Math.sin((deg * Math.PI) / 180) },
  ];
  expect(ids({ selectedLine: line(0.5) })).toEqual([]);
  expect(ids({ selectedLine: line(2) })).toEqual(["grainlineOff"]);
  expect(degreesFromHorizontal(line(178))).toBeCloseTo(2);
});

test("no warnings while calibrating or without a file", () => {
  expect(ids({ isCalibrating: true, patternScale: 2 })).toEqual([]);
  expect(ids({ hasFile: false, patternScale: 2 })).toEqual([]);
});

test("silenced and dismissed warnings are hidden; new scale returns", () => {
  const w = evaluateWarnings({ ...base, patternScale: 1.1, mirrored: true });
  expect(visibleWarnings(w, ["mirrored"], []).map((x) => x.id)).toEqual([
    "scaleNotOne",
  ]);
  expect(visibleWarnings(w, [], ["scaleNotOne:1.10"]).map((x) => x.id)).toEqual([
    "mirrored",
  ]);
  const w2 = evaluateWarnings({ ...base, patternScale: 1.2 });
  expect(visibleWarnings(w2, [], ["scaleNotOne:1.10"])).toHaveLength(1);
});

test("isMirrored uses the determinant", () => {
  expect(isMirrored(Matrix.eye(3))).toBe(false);
  expect(isMirrored(Matrix.from1DArray(3, 3, [-1, 0, 0, 0, 1, 0, 0, 0, 1]))).toBe(true);
  // 90 degree rotation is not mirrored
  expect(isMirrored(Matrix.from1DArray(3, 3, [0, -1, 0, 1, 0, 0, 0, 0, 1]))).toBe(false);
  // mirrored then rotated 90 degrees
  expect(isMirrored(Matrix.from1DArray(3, 3, [0, 1, 0, 1, 0, 0, 0, 0, 1]))).toBe(true);
});

test("parsing is forgiving", () => {
  expect(parseGuidanceSettings("nope").guideEnabled).toBeNull();
  expect(
    parseGuidanceSettings('{"guideEnabled":false,"silencedWarnings":["mirrored","x"]}'),
  ).toEqual({ guideEnabled: false, silencedWarnings: ["mirrored"] });
  expect(parseGuideProgress('{"step":99,"checked":["a",1]}')).toEqual({
    step: GUIDE_STEP_IDS.length - 1,
    checked: ["a"],
  });
  expect(clampStep(NaN)).toBe(0);
});
