import { useCallback, useEffect, useRef, useState } from "react";
import {
  AnnotationTool,
  Lesson,
  Stroke,
  addSlide,
  addStroke,
  clearSlide,
  deleteSlide,
  emptyLesson,
  goToSlide,
  lessonDraftKey,
  lessonKey,
  lessonsEqual,
  parseLesson,
  serializeLesson,
  undoStroke,
  THEME_COLOR,
} from "@/_lib/annotations";

/**
 * Teaching mode state. The working lesson is autosaved as a draft per file,
 * "save" stores it as the file's lesson.
 */
export function useTeaching(fileName: string | null) {
  const [active, setActive] = useState(false);
  const [tool, setTool] = useState<AnnotationTool>(AnnotationTool.Pen);
  const [color, setColor] = useState<string>(THEME_COLOR);
  const [spotlight, setSpotlight] = useState(false);
  const [spotlightRadius, setSpotlightRadius] = useState(150);
  const [lesson, setLesson] = useState<Lesson>(emptyLesson());
  const [saved, setSaved] = useState<Lesson | null>(null);
  const loadedFor = useRef<string | null>(null);

  // Load the draft (or saved lesson) when the file changes.
  useEffect(() => {
    if (!fileName) {
      loadedFor.current = null;
      setLesson(emptyLesson());
      setSaved(null);
      return;
    }
    const savedLesson = parseLesson(localStorage.getItem(lessonKey(fileName)));
    const draft = parseLesson(localStorage.getItem(lessonDraftKey(fileName)));
    setSaved(savedLesson);
    setLesson(draft ?? savedLesson ?? emptyLesson());
    loadedFor.current = fileName;
  }, [fileName]);

  // Autosave the draft so annotations survive a reload.
  useEffect(() => {
    if (!fileName || loadedFor.current !== fileName) return;
    localStorage.setItem(lessonDraftKey(fileName), serializeLesson(lesson));
  }, [lesson, fileName]);

  const save = useCallback(() => {
    if (!fileName) return;
    localStorage.setItem(lessonKey(fileName), serializeLesson(lesson));
    setSaved(lesson);
  }, [fileName, lesson]);

  const revert = useCallback(() => {
    setLesson(saved ?? emptyLesson());
  }, [saved]);

  return {
    active,
    setActive,
    tool,
    setTool,
    color,
    setColor,
    spotlight,
    setSpotlight,
    spotlightRadius,
    setSpotlightRadius,
    lesson,
    dirty: !lessonsEqual(lesson, saved ?? emptyLesson()),
    hasSaved: saved !== null,
    addStroke: (s: Stroke) => setLesson((l) => addStroke(l, s)),
    undo: () => setLesson(undoStroke),
    clear: () => setLesson(clearSlide),
    addSlide: () => setLesson(addSlide),
    deleteSlide: () => setLesson(deleteSlide),
    goTo: (i: number) => setLesson((l) => goToSlide(l, i)),
    save,
    revert,
  };
}

export type Teaching = ReturnType<typeof useTeaching>;
