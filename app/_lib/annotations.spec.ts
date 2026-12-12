import {
  AnnotationTool,
  addSlide,
  addStroke,
  clearSlide,
  currentSlide,
  deleteSlide,
  emptyLesson,
  parseLesson,
  serializeLesson,
  simplifyPoints,
  spotlightBackground,
  undoStroke,
  THEME_COLOR,
} from "@/_lib/annotations";

const stroke = {
  tool: AnnotationTool.Pen as AnnotationTool.Pen,
  color: THEME_COLOR,
  points: [{ x: 1.234, y: 2 }, { x: 5, y: 6 }],
};

test("strokes go to the current slide only", () => {
  let l = addStroke(emptyLesson(), stroke);
  l = addSlide(l);
  expect(l.current).toBe(1);
  expect(currentSlide(l).strokes).toHaveLength(0);
  expect(l.slides[0].strokes).toHaveLength(1);
  l = addStroke(l, stroke);
  expect(undoStroke(l).slides[1].strokes).toHaveLength(0);
  expect(clearSlide(l).slides[0].strokes).toHaveLength(1);
  expect(deleteSlide(l).slides).toHaveLength(1);
  expect(deleteSlide(emptyLesson()).slides).toHaveLength(1);
});

test("lessons round trip through JSON", () => {
  const l = addSlide(addStroke(emptyLesson(), stroke));
  const back = parseLesson(serializeLesson(l))!;
  expect(back.slides).toHaveLength(2);
  expect(back.current).toBe(1);
  expect(back.slides[0].strokes[0].points[0]).toEqual({ x: 1.23, y: 2 });
  expect(parseLesson("garbage")).toBeNull();
  expect(parseLesson('{"slides":[]}')).toBeNull();
});

test("simplifyPoints keeps the ends", () => {
  const pts = [0, 0.1, 0.2, 5].map((x) => ({ x, y: 0 }));
  const s = simplifyPoints(pts);
  expect(s[0]).toEqual(pts[0]);
  expect(s[s.length - 1]).toEqual(pts[3]);
  expect(s.length).toBeLessThan(pts.length);
});

test("spotlight background is a radial gradient at the cursor", () => {
  expect(spotlightBackground({ x: 10, y: 20 }, 100)).toContain("circle at 10px 20px");
});
