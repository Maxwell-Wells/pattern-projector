/**
 * Teaching / demo mode (LRN-04): freehand annotations drawn in pattern space,
 * grouped into slides that make up a lesson. Saved per file in localStorage.
 */

import { Point } from "@/_lib/point";

export enum AnnotationTool {
  None = "none",
  Pen = "pen",
  Highlighter = "highlighter",
}

export interface Stroke {
  tool: AnnotationTool.Pen | AnnotationTool.Highlighter;
  /** CSS colour; "theme" means the theme's stroke colour. */
  color: string;
  /** Points in pattern space, so strokes stay put when the pattern moves. */
  points: Point[];
}

export interface Slide {
  strokes: Stroke[];
}

export interface Lesson {
  slides: Slide[];
  /** Index of the slide being shown. */
  current: number;
}

export const THEME_COLOR = "theme";

/** Colour choices. The first follows the theme's stroke colour. */
export const ANNOTATION_COLORS = [
  THEME_COLOR,
  "#ef4444",
  "#3b82f6",
  "#eab308",
  "#22c55e",
  "#d946ef",
] as const;

/** Stroke width on screen in CSS px. */
export function strokeWidth(tool: Stroke["tool"]) {
  return tool === AnnotationTool.Highlighter ? 22 : 4;
}

export function strokeAlpha(tool: Stroke["tool"]) {
  return tool === AnnotationTool.Highlighter ? 0.35 : 1;
}

export function emptyLesson(): Lesson {
  return { slides: [{ strokes: [] }], current: 0 };
}

export function currentSlide(lesson: Lesson): Slide {
  return lesson.slides[lesson.current] ?? { strokes: [] };
}

function replaceCurrent(lesson: Lesson, slide: Slide): Lesson {
  const slides = lesson.slides.slice();
  slides[lesson.current] = slide;
  return { ...lesson, slides };
}

export function addStroke(lesson: Lesson, stroke: Stroke): Lesson {
  const slide = currentSlide(lesson);
  return replaceCurrent(lesson, { strokes: [...slide.strokes, stroke] });
}

export function undoStroke(lesson: Lesson): Lesson {
  const slide = currentSlide(lesson);
  return replaceCurrent(lesson, { strokes: slide.strokes.slice(0, -1) });
}

export function clearSlide(lesson: Lesson): Lesson {
  return replaceCurrent(lesson, { strokes: [] });
}

/** Insert an empty slide after the current one and show it. */
export function addSlide(lesson: Lesson): Lesson {
  const slides = lesson.slides.slice();
  slides.splice(lesson.current + 1, 0, { strokes: [] });
  return { slides, current: lesson.current + 1 };
}

/** Delete the current slide. A lesson always keeps at least one slide. */
export function deleteSlide(lesson: Lesson): Lesson {
  if (lesson.slides.length <= 1) {
    return emptyLesson();
  }
  const slides = lesson.slides.filter((_, i) => i !== lesson.current);
  return { slides, current: Math.min(lesson.current, slides.length - 1) };
}

export function goToSlide(lesson: Lesson, index: number): Lesson {
  const current = Math.min(Math.max(index, 0), lesson.slides.length - 1);
  return { ...lesson, current };
}

/** Drop points closer than `minDistance` to the previous kept point. */
export function simplifyPoints(points: Point[], minDistance = 1.5): Point[] {
  if (points.length <= 2) return points.slice();
  const out: Point[] = [points[0]];
  for (let i = 1; i < points.length - 1; i++) {
    const last = out[out.length - 1];
    if (Math.hypot(points[i].x - last.x, points[i].y - last.y) >= minDistance) {
      out.push(points[i]);
    }
  }
  out.push(points[points.length - 1]);
  return out;
}

// ---------------------------------------------------------------------------
// Persistence
// ---------------------------------------------------------------------------

export function lessonKey(fileName: string) {
  return `lesson:${fileName}`;
}

/** Autosaved working copy, so unsaved annotations survive a reload. */
export function lessonDraftKey(fileName: string) {
  return `lessonDraft:${fileName}`;
}

function round(n: number) {
  return Math.round(n * 100) / 100;
}

export function serializeLesson(lesson: Lesson): string {
  return JSON.stringify({
    current: lesson.current,
    slides: lesson.slides.map((s) => ({
      strokes: s.strokes.map((st) => ({
        tool: st.tool,
        color: st.color,
        points: st.points.map((p) => [round(p.x), round(p.y)]),
      })),
    })),
  });
}

function parseStroke(s: any): Stroke | null {
  if (!s || !Array.isArray(s.points)) return null;
  const tool =
    s.tool === AnnotationTool.Highlighter
      ? AnnotationTool.Highlighter
      : AnnotationTool.Pen;
  const points: Point[] = [];
  for (const p of s.points) {
    if (Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1])) {
      points.push({ x: p[0], y: p[1] });
    } else if (p && Number.isFinite(p.x) && Number.isFinite(p.y)) {
      points.push({ x: p.x, y: p.y });
    }
  }
  if (points.length === 0) return null;
  const color = typeof s.color === "string" ? s.color : THEME_COLOR;
  return { tool, color, points };
}

export function parseLesson(json: string | null): Lesson | null {
  if (!json) return null;
  try {
    const data = JSON.parse(json);
    if (!data || !Array.isArray(data.slides) || data.slides.length === 0) {
      return null;
    }
    const slides: Slide[] = data.slides.map((slide: any) => ({
      strokes: Array.isArray(slide?.strokes)
        ? (slide.strokes.map(parseStroke).filter(Boolean) as Stroke[])
        : [],
    }));
    const current = Number.isInteger(data.current) ? data.current : 0;
    return goToSlide({ slides, current: 0 }, current);
  } catch (e) {
    return null;
  }
}

export function lessonsEqual(a: Lesson | null, b: Lesson | null) {
  if (a === null || b === null) return a === b;
  // Compare content, not the slide being shown.
  return (
    serializeLesson({ ...a, current: 0 }) ===
    serializeLesson({ ...b, current: 0 })
  );
}

// ---------------------------------------------------------------------------
// Spotlight
// ---------------------------------------------------------------------------

/** CSS background that dims everything except a circle around `center`. */
export function spotlightBackground(
  center: Point,
  radius: number,
  dim = 0.82,
): string {
  const r = Math.max(radius, 1);
  return `radial-gradient(circle at ${Math.round(center.x)}px ${Math.round(center.y)}px, transparent ${r}px, rgba(0, 0, 0, ${dim}) ${r + 2}px)`;
}
