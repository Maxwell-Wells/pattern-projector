import { fitSize, stepSelection } from "./line-controls";

describe("stepSelection", () => {
  it("returns -1 when there are no lines", () => {
    expect(stepSelection(-1, 0, 1)).toBe(-1);
    expect(stepSelection(3, 0, -1)).toBe(-1);
  });
  it("starts at the first/last line when nothing is selected", () => {
    expect(stepSelection(-1, 4, 1)).toBe(0);
    expect(stepSelection(-1, 4, -1)).toBe(3);
  });
  it("wraps around", () => {
    expect(stepSelection(3, 4, 1)).toBe(0);
    expect(stepSelection(0, 4, -1)).toBe(3);
    expect(stepSelection(1, 4, 1)).toBe(2);
  });
});

describe("fitSize", () => {
  it("scales down but never up", () => {
    expect(fitSize(1000, 500, 500)).toEqual({
      width: 500,
      height: 250,
      scale: 0.5,
    });
    expect(fitSize(100, 50, 500)).toEqual({ width: 100, height: 50, scale: 1 });
  });
});
