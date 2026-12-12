import { calibratePhoto } from "./calibration";
import { createRgba } from "./raster";
import { PhotoState, formatUnit, parseUnit, resolveRefs } from "./model";

function photo(id: number, refs: PhotoState["refs"]): PhotoState {
  return {
    id,
    name: "a",
    key: "a",
    image: createRgba(1, 1),
    url: "",
    mode: "grid",
    refs,
    lines: [],
    sheetOffset: { x: 0, y: 0 },
  };
}

test("shared points take their table position from the other photo", () => {
  const refs = [
    { image: { x: 0, y: 0 }, world: { x: 0, y: 0 } },
    { image: { x: 100, y: 0 }, world: { x: 100, y: 0 } },
    { image: { x: 100, y: 100 }, world: { x: 100, y: 100 } },
    { image: { x: 0, y: 100 }, world: { x: 0, y: 100 } },
  ];
  const cal = calibratePhoto({
    width: 200,
    height: 200,
    references: refs,
    lines: [],
    lensMode: "none",
  })!;
  const b = photo(2, [
    {
      id: 1,
      image: { x: 5, y: 5 },
      world: null,
      shared: { photoId: 1, image: { x: 50, y: 60 } },
    },
    { id: 2, image: { x: 6, y: 6 }, world: null },
  ]);
  const out = resolveRefs(b, new Map([[1, cal]]));
  expect(out).toHaveLength(1);
  expect(out[0].world.x).toBeCloseTo(50);
  expect(out[0].world.y).toBeCloseTo(60);
  expect(resolveRefs(b, new Map())).toHaveLength(0);
});

test("unit conversion round trips", () => {
  expect(parseUnit("1", "in")).toBeCloseTo(25.4);
  expect(formatUnit(25.4, "in")).toBe("1");
  expect(parseUnit("", "mm")).toBeNull();
  expect(parseUnit("2,5", "cm")).toBeCloseTo(25);
});
