import { EdgeInsets } from "@/_lib/interfaces/edge-insets";
import {
  StitchSettings,
  TileOffset,
  TrimMargins,
} from "@/_lib/interfaces/stitch-settings";

interface SetAction {
  type: "set";
  stitchSettings: StitchSettings;
}

interface SetPageRangeAction {
  type: "set-page-range";
  pageRange: string;
}

interface SetLineCountAction {
  type: "set-line-count";
  lineCount: number;
  pageCount: number;
}

interface StepLineCountAction {
  type: "step-line-count";
  pageCount: number;
  step: number;
}

interface StepHorizontalAction {
  type: "step-horizontal";
  step: number;
}

interface StepVerticalAction {
  type: "step-vertical";
  step: number;
}

interface SetEdgeInsetsAction {
  type: "set-edge-insets";
  edgeInsets: EdgeInsets;
}

interface SetPageOffsetAction {
  type: "set-page-offset";
  page: number;
  offset: TileOffset;
}

interface ResetPageOffsetsAction {
  type: "reset-page-offsets";
}

interface SetTrimAction {
  type: "set-trim";
  trim: TrimMargins | null;
}

export type StitchSettingsAction =
  | SetPageOffsetAction
  | ResetPageOffsetsAction
  | SetTrimAction
  | SetAction
  | SetPageRangeAction
  | StepLineCountAction
  | SetLineCountAction
  | StepHorizontalAction
  | StepVerticalAction
  | SetEdgeInsetsAction;

export default function stitchSettingsReducer(
  stitchSettings: StitchSettings,
  action: StitchSettingsAction,
): StitchSettings {
  const newStitchSettings = reduceStitchSettings(stitchSettings, action);
  localStorage.setItem(
    newStitchSettings.key,
    JSON.stringify(newStitchSettings),
  );
  return newStitchSettings;
}

function reduceStitchSettings(
  stitchSettings: StitchSettings,
  action: StitchSettingsAction,
): StitchSettings {
  switch (action.type) {
    case "set":
      return action.stitchSettings;
    case "set-page-range":
      return { ...stitchSettings, pageRange: action.pageRange };
    case "set-line-count": {
      const lineCount =
        action.pageCount >= action.lineCount && action.lineCount >= 0
          ? action.lineCount
          : stitchSettings.lineCount;
      return { ...stitchSettings, lineCount };
    }
    case "step-line-count": {
      const count = stitchSettings.lineCount + action.step;
      const lineCount =
        count <= action.pageCount && count >= 0
          ? count
          : stitchSettings.lineCount;
      return { ...stitchSettings, lineCount };
    }
    case "step-horizontal": {
      const horizontal = Math.max(
        0,
        stitchSettings.edgeInsets.horizontal + action.step,
      );
      return {
        ...stitchSettings,
        edgeInsets: { ...stitchSettings.edgeInsets, horizontal },
      };
    }
    case "step-vertical": {
      const vertical = Math.max(
        0,
        stitchSettings.edgeInsets.vertical + action.step,
      );
      return {
        ...stitchSettings,
        edgeInsets: { ...stitchSettings.edgeInsets, vertical },
      };
    }
    case "set-edge-insets": {
      return { ...stitchSettings, edgeInsets: action.edgeInsets };
    }
    case "set-page-offset": {
      const pageOffsets = { ...(stitchSettings.pageOffsets ?? {}) };
      const { x, y, rotation } = action.offset;
      if (x === 0 && y === 0 && rotation === 0) {
        delete pageOffsets[String(action.page)];
      } else {
        pageOffsets[String(action.page)] = { x, y, rotation };
      }
      return { ...stitchSettings, pageOffsets };
    }
    case "reset-page-offsets": {
      return { ...stitchSettings, pageOffsets: {} };
    }
    case "set-trim": {
      return { ...stitchSettings, trim: action.trim };
    }
  }
}
