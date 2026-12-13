import { describe, expect, it } from "@jest/globals";
import { sanitizePiece } from "../pieces/storage";
import { createShapePiece } from "../pieces/create";
import {
  defaultNicheSettings,
  emptyNicheDoc,
  parseNicheDoc,
  parseNicheSettings,
  serializeNicheDoc,
} from "./storage";

describe("niche doc", () => {
  it("round-trips", () => {
    const doc = {
      ...emptyNicheDoc("a.pdf"),
      hide: [
        { x: 0, y: 0 },
        { x: 10, y: 0 },
        { x: 5, y: 9 },
      ],
      zones: [
        {
          id: "z",
          kind: "avoid" as const,
          points: [
            { x: 0, y: 0 },
            { x: 1, y: 0 },
            { x: 1, y: 1 },
          ],
        },
      ],
      flaws: [{ id: "f", at: { x: 1, y: 2 }, radius: 5, hiddenOk: true }],
      arrows: [
        {
          id: "a",
          kind: "stretch" as const,
          from: { x: 0, y: 0 },
          to: { x: 5, y: 5 },
        },
      ],
      performers: ["Ann"],
      performerFilter: "Ann",
      periodNote: "Arnold p. 34",
    };
    expect(parseNicheDoc(serializeNicheDoc(doc), "a.pdf")).toEqual(doc);
  });
  it("is defensive", () => {
    expect(parseNicheDoc("{not json", "x")).toEqual(emptyNicheDoc("x"));
    expect(parseNicheDoc(null, "x")).toEqual(emptyNicheDoc("x"));
    const d = parseNicheDoc(
      JSON.stringify({
        hide: [{ x: 1 }],
        zones: [{ id: "z", kind: "bogus", points: [{ x: 0, y: 0 }] }, 5],
        flaws: [{ id: "f" }],
        arrows: "no",
      }),
      "x",
    );
    expect(d.hide).toBeNull();
    expect(d.zones).toEqual([]);
    expect(d.flaws).toEqual([]);
    expect(d.arrows).toEqual([]);
  });
});

describe("niche settings", () => {
  it("defaults and round-trips", () => {
    const d = defaultNicheSettings();
    expect(d.leather.stitchPitchMm).toBe(3.85);
    expect(d.quilting.allowanceMm).toBeCloseTo(6.35);
    expect(parseNicheSettings(JSON.stringify(d))).toEqual(d);
  });
  it("repairs bad values", () => {
    const s = parseNicheSettings(
      JSON.stringify({
        leather: { stitchPitchMm: -1, stitchFit: "x" },
        modes: { leather: true, foam: "yes" },
      }),
    );
    expect(s.leather.stitchPitchMm).toBe(3.85);
    expect(s.leather.stitchFit).toBe("even");
    expect(s.modes.leather).toBe(true);
    expect(s.modes.foam).toBe(false);
    expect(parseNicheSettings("garbage")).toEqual(defaultNicheSettings());
  });
});

describe("piece niche data", () => {
  it("survives sanitizePiece and drops junk", () => {
    const p = createShapePiece({
      shape: { type: "rectangle", width: 10, height: 10 },
      at: { x: 0, y: 0 },
      pieces: [],
    });
    const withNiche = {
      ...p,
      niche: {
        performer: " Ann ",
        side: "L",
        bevels: [
          { edge: 1, deg: 45, dir: "in" },
          { edge: -1, deg: 10 },
          { edge: 0, deg: 120 },
        ],
        crosshair: true,
        recuts: 2,
        junk: 1,
      },
    };
    const s = sanitizePiece(JSON.parse(JSON.stringify(withNiche)))!;
    expect(s.niche).toEqual({
      performer: "Ann",
      side: "L",
      bevels: [{ edge: 1, deg: 45, dir: "in" }],
      crosshair: true,
      cutAgainCount: 2,
    });
    expect(sanitizePiece(JSON.parse(JSON.stringify(p)))!.niche).toBeUndefined();
    // The new name wins over the legacy `recuts`.
    expect(
      sanitizePiece(
        JSON.parse(
          JSON.stringify({ ...p, niche: { cutAgainCount: 3, recuts: 1 } }),
        ),
      )!.niche,
    ).toEqual({ cutAgainCount: 3 });
  });
});
