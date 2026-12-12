/**
 * Pattern-piece layer: public API of the pure modules.
 * React bindings live in app/_hooks/use-pieces.tsx. See docs/piece-model.md.
 */
export * from "./model";
export * as geometry from "./geometry";
export * from "./contour";
export * from "./shapes";
export * from "./transform";
export * from "./cutting";
export * from "./create";
export * from "./storage";
export * from "./reducer";
export * from "./decorations";
export * from "./offset";
export * from "./seam";
export * from "./derive";
export * from "./truing";
export * from "./alter/types";
export * from "./alter/history";
export * from "./alter/wizards";
export * from "./alter/seams";
export * from "./alter/feedback";
export * from "./alter/recipes";
export * from "./alter/grade";
export * from "./alter/blend";
export * from "./alter/sizing";
export { applyOp, replay, snapToOutline } from "./alter/ops";
export * from "./markings";
