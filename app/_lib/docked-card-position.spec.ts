import { otherDockPosition, parseDockPosition } from "./docked-card-position";

describe("docked card position", () => {
  it("defaults to the bottom", () => {
    expect(parseDockPosition(null)).toBe("bottom");
    expect(parseDockPosition("sideways")).toBe("bottom");
    expect(parseDockPosition("top")).toBe("top");
  });
  it("toggles", () => {
    expect(otherDockPosition("top")).toBe("bottom");
    expect(otherDockPosition("bottom")).toBe("top");
  });
});
