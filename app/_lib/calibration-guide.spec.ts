import {
  CALIBRATION_GUIDE_STEPS,
  needsAnswer,
  orientationLayout,
} from "./calibration-guide";

describe("calibration guide steps", () => {
  it("checks the orientation after focusing and before the keystone", () => {
    const i = CALIBRATION_GUIDE_STEPS.indexOf("orientation");
    expect(CALIBRATION_GUIDE_STEPS[i - 1]).toBe("focus");
    expect(CALIBRATION_GUIDE_STEPS[i + 1]).toBe("keystone");
    expect(CALIBRATION_GUIDE_STEPS).toHaveLength(8);
  });

  it("can't click past the orientation question", () => {
    expect(needsAnswer("orientation")).toBe(true);
    expect(needsAnswer("mount")).toBe(false);
    expect(needsAnswer("drag")).toBe(false);
    expect(needsAnswer("keystone")).toBe(false);
  });
});

describe("orientation check layout", () => {
  it.each([
    [1920, 1080],
    [1366, 768],
    [800, 600],
  ])("is not symmetric at %ix%i", (w, h) => {
    const l = orientationLayout(w, h);
    // The arrow points right and is off-centre, so a mirror image points left.
    expect(l.arrow[1].x).toBeGreaterThan(l.arrow[0].x);
    expect((l.arrow[0].x + l.arrow[1].x) / 2).not.toBeCloseTo(w / 2);
    // TOP sits above the sentence, which sits above the arrow.
    expect(l.topLabel.y).toBeLessThan(l.text.y);
    expect(l.text.y).toBeLessThan(l.arrow[0].y);
    // Everything stays on the canvas.
    for (const p of [l.topLabel, l.text, ...l.arrow, l.rightLabel]) {
      expect(p.x).toBeGreaterThan(0);
      expect(p.x).toBeLessThan(w);
      expect(p.y).toBeGreaterThan(0);
      expect(p.y).toBeLessThan(h);
    }
  });
});
