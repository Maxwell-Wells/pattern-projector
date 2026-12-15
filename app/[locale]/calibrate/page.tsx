"use client";

import { calibrationContextKey } from "@/_lib/multi-projector";
import { Matrix, inverse } from "ml-matrix";
import React, {
  ChangeEvent,
  CSSProperties,
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from "react";
import { FullScreen, useFullScreenHandle } from "react-full-screen";

import CalibrationCanvas from "@/_components/canvases/calibration-canvas";
import Draggable from "@/_components/draggable";
import Header from "@/_components/header";
import {
  RestoreTransforms,
  checkIsConcave,
  getPerspectiveTransformFromPoints,
  translate,
} from "@/_lib/geometry";
import isValidFile from "@/_lib/is-valid-file";
import { takeHandoff } from "@/_lib/digitize/handoff";
import {
  CadDrawing,
  CadParseResult,
  CadUnits,
  buildCadDrawing,
  isCadFileName,
  parseCad,
  userUnits,
} from "@/_lib/cad";
import CadInfoPanel from "@/_components/cad-info-panel";
import CadUnitsModal from "@/_components/cad-units-modal";
import {
  getDefaultUnitPreferences,
  parseLengthAs,
  sanitizeLengthInput,
  sanitizeUnitPreferences,
  UNIT_PREFERENCES_KEY,
  UnitPreferences,
} from "@/_lib/measure-units";
import {
  backgroundColor,
  DisplaySettings,
  getDefaultDisplaySettings,
  isDarkTheme,
  themeFilter,
  Theme,
} from "@/_lib/display-settings";
import { sanitizeDisplayStyle } from "@/_lib/display-style";
import { getPtDensity, IN } from "@/_lib/unit";
import { visible } from "@/_components/theme/css-functions";
import { useTranslations } from "next-intl";
import MeasureCanvas from "@/_components/canvases/measure-canvas";
import { getDefaultMenuStates, MenuStates } from "@/_lib/menu-states";
import MovementPad from "@/_components/movement-pad";
import { createPointsReducer } from "@/_reducers/pointsReducer";
import useMultiProjectorConfig from "@/_hooks/use-multi-projector-config";
import MultiProjectorPanel from "@/_components/multi-projector-panel";
import MultiProjectorBridge from "@/_components/multi-projector-bridge";
import {
  BlendMaskCanvas,
  SeamCheckCanvas,
} from "@/_components/canvases/blend-canvas";
import {
  convertConfigUnit,
  pointsKey,
  regionOffsetPt,
  updateRegion,
} from "@/_lib/multi-projector";
import {
  FilePayload,
  SYNC_CHANNEL_NAME,
  SyncEndpoint,
  SyncState,
  createThrottle,
  fileIdentity,
  newWindowId,
} from "@/_lib/multi-projector-sync";
import Filters from "@/_components/filters";
import CalibrationContext, {
  ContextIssue,
  diagnoseCalibrationContext,
  enableScreenDetails,
  getCalibrationContext,
  getContextSignature,
  getIsInvalidatedCalibrationContext,
  getIsInvalidatedCalibrationContextWithPointerEvent,
  getSavedCalibrationContext,
  logCalibrationContextDifferences,
  ScreenDetailsStatus,
} from "@/_lib/calibration-context";
import {
  appendOverrideLog,
  canMarkVerified,
  getCalibrationSignature,
  getEmptyVerificationRecord,
  getVerificationStatus,
  markOverridden,
  markVerified,
  OverrideLogEntry,
  parseVerificationRecord,
  reconcileVerification,
  VerificationRecord,
  VerificationState,
} from "@/_lib/calibration-verification";
import { normalizeTestKitSettings, TestKitSettings } from "@/_lib/test-kit";
import VerificationCanvas from "@/_components/canvases/verification-canvas";
import useSizeIsolation from "@/_hooks/use-size-isolation";
import SizeMenu, { PickMode } from "@/_components/menus/size-menu";
import ScaleCheckPanel, {
  ScaleCheckStatus,
} from "@/_components/scale-check-panel";
import PatternPicker from "@/_components/pattern-picker";
import { PatternAnalysis, PatternAnalyzer } from "@/_lib/pattern-analyzer";
import { LineStyle } from "@/_lib/line-styles";
import {
  isTrueScale,
  LengthUnit,
  loadScaleCheck,
  manualScaleCheck,
  measurement,
  saveScaleCheck,
  ScaleCheckResult,
} from "@/_lib/scale-check";
import { strokeColor } from "@/_lib/display-settings";
import CalibrationStatusBadge, {
  useIssueText,
  useStatusText,
} from "@/_components/calibration-status-badge";
import { useKeyDown } from "@/_hooks/use-key-down";
import { KeyCode } from "@/_lib/key-code";
import WarningIcon from "@/_icons/warning-icon";
import PdfViewer from "@/_components/pdf-viewer";
import { Transformable } from "@/_hooks/use-transform-context";
import OverlayCanvas from "@/_components/canvases/overlay-canvas";
import stitchSettingsReducer from "@/_reducers/stitchSettingsReducer";
import {
  LineDirection,
  StitchSettings,
} from "@/_lib/interfaces/stitch-settings";
import { IconButton } from "@/_components/buttons/icon-button";
import FullScreenExitIcon from "@/_icons/full-screen-exit-icon";
import FullScreenIcon from "@/_icons/full-screen-icon";
import { Layers } from "@/_lib/layers";
import useLayers from "@/_hooks/use-layers";
import ExpandMoreIcon from "@/_icons/expand-more-icon";
import { LoadStatusEnum } from "@/_lib/load-status-enum";
import LoadingSpinner from "@/_icons/loading-spinner";
import TroubleshootingButton from "@/_components/troubleshooting-button";
import { ButtonColor } from "@/_components/theme/colors";
import MailModal from "@/_components/mail-modal";
import SideMenu from "@/_components/menus/side-menu";
import Modal from "@/_components/modal/modal";
import { ModalTitle } from "@/_components/modal/modal-title";
import ModalContent from "@/_components/modal/modal-content";
import { ModalText } from "@/_components/modal/modal-text";
import { ModalActions } from "@/_components/modal/modal-actions";
import { Button } from "@/_components/buttons/button";
import { erosionFilter } from "@/_lib/erode";
import SvgViewer from "@/_components/svg-viewer";
import SvgDpiModal from "@/_components/svg-dpi-modal";
import { toggleFullScreen } from "@/_lib/full-screen";
import { PiecesNicheProvider } from "@/_hooks/use-niche";
import RemoteHostProvider from "@/_components/remote/remote-host";
import VoiceControl from "@/_components/voice/voice-control";
import CameraTools from "@/_components/camera/camera-tools";
import { LineColourName, lineColourFilter } from "@/_lib/camera/contrast";
import { loadLineColour } from "@/_lib/camera/storage";
import { LineControls, LineSummary } from "@/_lib/line-controls";
import NicheLayer from "@/_components/niche/niche-layer";
import MarkingBar from "@/_components/pieces/marking-bar";
import PieceSource from "@/_components/pieces/piece-source";
import PiecesLayer from "@/_components/pieces/pieces-layer";
import PiecesInteraction from "@/_components/pieces/pieces-interaction";
import PieceMenu from "@/_components/pieces/piece-menu";
import { ProjectProvider } from "@/_hooks/use-project";
import ProjectBootstrap from "@/_components/projects/project-bootstrap";
import WarningBanner from "@/_components/projects/warning-banner";
import RecutBar from "@/_components/projects/recut-bar";
import { layoutSignature } from "@/_lib/pieces";
import { LayoutProvider } from "@/_hooks/use-layout";
import LayoutProjection, {
  LayoutInteraction,
} from "@/_components/layout/layout-projection";
import LayoutPlanner from "@/_components/layout/layout-planner";
import { Line } from "@/_lib/interfaces/line";
import GuidePanel, { GuideTab } from "@/_components/guidance/guide-panel";
import WarningBadges from "@/_components/guidance/warning-badges";
import TeachingLayer from "@/_components/guidance/teaching-layer";
import TeachingToolbar from "@/_components/guidance/teaching-toolbar";
import { useGuidanceSettings, useGuideProgress } from "@/_hooks/use-guidance";
import { useTeaching } from "@/_hooks/use-teaching";
import {
  CALIBRATION_VERIFIED_KEY,
  calibrationFingerprint,
} from "@/_lib/guidance";
import {
  AccessibilitySettings,
  getDefaultAccessibilitySettings,
  loadAccessibilitySettings,
  saveAccessibilitySettings,
} from "@/_lib/accessibility-settings";
import { getReachZoneGridRect, getWorkingCenter } from "@/_lib/reach-zone";
import AccessibilitySettingsModal from "@/_components/accessibility-settings-modal";
import {
  AnnounceProvider,
  LiveRegion,
  useAnnouncerState,
} from "@/_hooks/use-announcer";
import { TileAssemblyProvider } from "@/_hooks/use-tile-assembly";
import { FabricProvider } from "@/_hooks/use-fabric-context";
import FabricCanvas from "@/_components/fabric/fabric-canvas";
import Minimap from "@/_components/fabric/minimap";
import useWorkspace from "@/_hooks/use-workspace";
import RestoreToast from "@/_components/restore-toast";
import NotTrueSizeBanner from "@/_components/not-true-size-banner";
import { useToolSettings } from "@/_hooks/use-tool-settings";
import { cameraToolsVisible } from "@/_lib/simple-mode";
import {
  PROJECT_ANYWAY_KEY,
  ProjectBlockReason,
  hasEverVerified,
  projectBlockReason,
} from "@/_lib/projection-readiness";
import { getHistoryShortcut, isTextInput } from "@/_lib/history-shortcut";
import { loadLastFile, saveLastFile } from "@/_lib/last-file-store";
import {
  CONTROL_GRID_SIZES,
  DEFAULT_CONTROL_GRID_SIZE,
  MeshWarp,
  REFINED_CALIBRATION_KEY,
  RefinedCalibration,
  computeResidualReport,
  emptyOffsets,
  makeProjection,
  shiftWarp,
  windowCalibration,
  moveControlPointOffsets,
  parseRefinedCalibration,
  resampleOffsets,
} from "@/_lib/warp";
import { Point } from "@/_lib/point";
import { nextControlPoint } from "@/_components/canvases/calibration-canvas";
import RefineCalibrationPanel from "@/_components/refine-calibration-panel";
import InlineSelect from "@/_components/inline-select";
import Tooltip from "@/_components/tooltip/tooltip";

function defaultRefinedCalibration(): RefinedCalibration {
  return {
    enabled: false,
    gridSize: DEFAULT_CONTROL_GRID_SIZE,
    offsets: emptyOffsets(DEFAULT_CONTROL_GRID_SIZE),
    report: null,
  };
}
import useCalibrationTools from "@/_hooks/use-calibration-tools";
import CalibrationToolsLayer from "@/_components/calibration/calibration-tools-layer";
import CalibrationToolsMenu from "@/_components/calibration/calibration-tools-menu";
import { CalibrationProfile } from "@/_lib/calibration-profiles";
import {
  correctionInPatternPixels,
  getThicknessCorrection,
} from "@/_lib/calibration-corrections";
import TableControls from "@/_components/table-controls";
import ControlsModal from "@/_components/controls-modal";
import { LineActions, LineStatus } from "@/_components/canvases/measure-canvas";
import {
  CONTROLS_STORAGE_KEY,
  ControlsConfig,
  LOCK_STORAGE_KEY,
  estimateScreenPxPerMm,
  getDefaultControlsConfig,
  parseControlsConfig,
} from "@/_lib/table-controls";

const defaultStitchSettings = {
  lineCount: 1,
  edgeInsets: { horizontal: 0, vertical: 0 },
  pageRange: "1-",
  lineDirection: LineDirection.Column,
} as StitchSettings;

export default function Page() {
  // Default dimensions should be available on most cutting mats and large enough to get an accurate calibration
  const defaultWidthDimensionValue = "24";
  const defaultHeightDimensionValue = "16";

  const maxPoints = 4; // One point per vertex in rectangle

  const fullScreenHandle = useFullScreenHandle();

  const [displaySettings, setDisplaySettings] = useState<DisplaySettings>(
    getDefaultDisplaySettings(),
  );
  const [calibrationValidated, setCalibrationValidated] =
    useState<boolean>(false);
  const [widthInput, setWidthInput] = useState(defaultWidthDimensionValue);
  const [heightInput, setHeightInput] = useState(defaultHeightDimensionValue);
  const [unitOfMeasure, setUnitOfMeasure] = useState(IN);
  // Multi-projector tiling (CAL-09): a window with a region calibrates and
  // projects only its part of the table.
  const multi = useMultiProjectorConfig();
  const region = multi.active && multi.profile ? multi.profile.region : null;
  const width = region
    ? region.width
    : calibrationDimension(widthInput, unitOfMeasure);
  const height = region
    ? region.height
    : calibrationDimension(heightInput, unitOfMeasure);
  const isFollower = multi.active && multi.scope?.isController === false;
  const [panelOpen, setPanelOpen] = useState(false);
  const [seamCheck, setSeamCheckState] = useState(false);
  const [unitPreferences, setUnitPreferences] = useState<UnitPreferences>(
    getDefaultUnitPreferences(),
  );
  const [measureToolsOpen, setMeasureToolsOpen] = useState(false);
  const [isCalibrating, setIsCalibrating] = useState(true);
  const [fileLoadStatus, setFileLoadStatus] = useState<LoadStatusEnum>(
    LoadStatusEnum.DEFAULT,
  );
  const [lineThicknessStatus, setLineThicknessStatus] =
    useState<LoadStatusEnum>(LoadStatusEnum.DEFAULT);
  const [perspective, setPerspective] = useState<Matrix>(Matrix.identity(3, 3));
  const [file, setFile] = useState<File | null>(null);
  const [calibrationTransform, setCalibrationTransform] = useState<Matrix>(
    Matrix.identity(3, 3),
  );
  const [restoreTransforms, setRestoreTransforms] =
    useState<RestoreTransforms | null>(null);
  const [pageCount, setPageCount] = useState<number>(0);
  const [layoutWidth, setLayoutWidth] = useState<number>(0);
  const [layoutHeight, setLayoutHeight] = useState<number>(0);
  const [lineThickness, setLineThickness] = useState<number>(0);
  const [svgDpi, setSvgDpi] = useState<number | null>(null);
  const [svgDpiPromptOpen, setSvgDpiPromptOpen] = useState(false);
  // Imported CAD file (DXF, HPGL): drawn as an SVG at true size. `cadSource`
  // keeps what is needed to redraw it when the user changes the units.
  const [cadSource, setCadSource] = useState<{
    fileName: string;
    parsed: CadParseResult;
    drawing: CadDrawing;
  } | null>(null);
  // A DXF that doesn't state its units, waiting for the user to choose.
  const [cadUnitsPrompt, setCadUnitsPrompt] = useState<{
    fileName: string;
    parsed: CadParseResult;
  } | null>(null);
  const [cadError, setCadError] = useState<"empty" | "unreadable" | null>(null);
  const [measuring, setMeasuring] = useState<boolean>(false);
  // Fabric layout projection (opt-in, LAY-01): replaces the piece view.
  const [layoutProjecting, setLayoutProjecting] = useState<boolean>(false);
  const [magnifying, setMagnifying] = useState<boolean>(false);
  const [zoomedOut, setZoomedOut] = useState<boolean>(false);
  const [menusHidden, setMenusHidden] = useState<boolean>(false);
  const [isIdle, setIsIdle] = useState(false);
  // DISP-03: line colour chosen from the camera's fabric sample (only applied to the Dark theme)
  const [lineColour, setLineColour] = useState<LineColourName | null>(null);
  const [menuStates, setMenuStates] = useState<MenuStates>(
    getDefaultMenuStates(),
  );
  const [showingMovePad, setShowingMovePad] = useState(false);
  const [corners, setCorners] = useState<Set<number>>(new Set([0]));
  const [showCalibrationAlert, setShowCalibrationAlert] = useState(false);
  const [fullScreenTooltipVisible, setFullScreenTooltipVisible] =
    useState(true);
  const [buttonColor, setButtonColor] = useState<ButtonColor>(
    ButtonColor.PURPLE,
  );
  const [mailOpen, setMailOpen] = useState(false);
  const [errorMessage, setErrorMessage] = useState<null | string>(null);
  // Bumped when the source pages finish rendering, so pieces re-clip them.
  const [renderVersion, setRenderVersion] = useState(0);
  const [projectId, setProjectId] = useState<string | null>(null);
  const [accessibilityOpen, setAccessibilityOpen] = useState(false);
  const [accessibilitySettings, setAccessibilitySettingsState] =
    useState<AccessibilitySettings>(getDefaultAccessibilitySettings());
  const [announcement, announce] = useAnnouncerState();
  const [lineMenuContainer, setLineMenuContainer] =
    useState<HTMLDivElement | null>(null);
  // Calibration verification (TRUST-01, CAL-04, CAL-10)
  const [verification, setVerificationState] = useState<VerificationRecord>(
    getEmptyVerificationRecord(),
  );
  const [lastVerified, setLastVerified] = useState<number | null>(null);
  const [contextIssues, setContextIssues] = useState<ContextIssue[]>([]);
  // null until the saved context has been read
  const [savedContextSignature, setSavedContextSignature] = useState<
    string | null
  >(null);
  const [testKitRaw, setTestKitRaw] = useState<unknown>(null);
  const [screenDetailsStatus, setScreenDetailsStatus] =
    useState<ScreenDetailsStatus>(ScreenDetailsStatus.Unsupported);
  // Refined (multi-point) calibration. Off by default: 4 corners stays the
  // simple path for beginners.
  const [refined, setRefined] = useState<RefinedCalibration>(
    defaultRefinedCalibration,
  );
  const [selectedControlPoint, setSelectedControlPoint] = useState(1);
  const [warpUnsupported, setWarpUnsupported] = useState(false);
  const [contentVersion, setContentVersion] = useState(0);
  const [calibrationLoaded, setCalibrationLoaded] = useState(false);

  // Table controls (CTRL-01/02/06) and lock mode (POS-08)
  const [controlsConfig, setControlsConfigState] = useState<ControlsConfig>(
    getDefaultControlsConfig(),
  );
  const [controlsOpen, setControlsOpen] = useState(false);
  const [locked, setLockedState] = useState(false);
  const [lineStatus, setLineStatus] = useState<LineStatus>({
    selected: -1,
    total: 0,
    cut: 0,
  });
  const lineActionsRef = useRef<LineActions | null>(null);
  // Voice commands (hands-free control)
  const [voiceOpen, setVoiceOpen] = useState(false);
  const [voiceListening, setVoiceListening] = useState(false);
  // Companion controller (remote) access to the line tool
  const lineControlsRef = useRef<LineControls | null>(null);
  const [lineSummary, setLineSummary] = useState<LineSummary>({
    count: 0,
    selected: -1,
  });
  const setControlsConfig = useCallback((config: ControlsConfig) => {
    setControlsConfigState(config);
    localStorage.setItem(CONTROLS_STORAGE_KEY, JSON.stringify(config));
  }, []);
  const setLocked = useCallback((value: boolean) => {
    setLockedState(value);
    localStorage.setItem(LOCK_STORAGE_KEY, String(value));
  }, []);

  const pointsStorageKey = multi.loaded ? pointsKey() : "points";
  const pointsReducer = useMemo(
    () => createPointsReducer(pointsStorageKey),
    [pointsStorageKey],
  );
  const [points, dispatch] = useReducer(pointsReducer, []);
  const [stitchSettings, dispatchStitchSettings] = useReducer(
    stitchSettingsReducer,
    defaultStitchSettings,
  );
  const { layers, dispatchLayersAction } = useLayers(file?.name ?? "default");
  const setLayers = useCallback(
    (l: Layers) => dispatchLayersAction({ type: "set-layers", layers: l }),
    [dispatchLayersAction],
  );
  // Per-file working state (transform, lines, pattern scale) with undo/redo
  // history, autosaved to localStorage and restored when the file is reopened.
  const workspace = useWorkspace(magnifying || zoomedOut);
  const { patternScale, dispatchPatternScaleAction } = workspace;
  const [restoreToastOpen, setRestoreToastOpen] = useState(false);
  const dismissRestoreToast = useCallback(() => setRestoreToastOpen(false), []);
  // Set while the last session's file is being reopened after a reload.
  const recoveringRef = useRef(false);
  const patternScaleFactor =
    Number(patternScale) === 0 ? 1 : Number(patternScale);

  // SIZE-01 / IMP-03: line styles and "my size", remembered per file.
  const fileName = file?.name ?? null;
  const { sizeIsolation, dispatchSizeIsolation } = useSizeIsolation(fileName);
  const [lineStyles, setLineStyles] = useState<LineStyle[]>([]);
  const analyzerRef = useRef<PatternAnalyzer | null>(null);
  const [pickMode, setPickMode] = useState<PickMode | null>(null);
  const [pickedStyle, setPickedStyle] = useState<string | null>(null);
  // IMP-05: scale check on import, remembered per file.
  const [scaleCheck, setScaleCheck] = useState<ScaleCheckResult | null>(null);
  const [scaleCheckStatus, setScaleCheckStatus] =
    useState<ScaleCheckStatus>("idle");
  const [scaleCorners, setScaleCorners] = useState<Point[]>([]);
  const [manualValue, setManualValue] = useState("1");
  const [manualUnit, setManualUnit] = useState<LengthUnit>("in");

  const timeoutRef = useRef<NodeJS.Timeout | null>(null);

  // Load a saved calibration profile into the live calibration state
  const applyProfile = useCallback((profile: CalibrationProfile) => {
    dispatch({ type: "set", points: profile.points });
    setWidthInput(profile.width);
    setHeightInput(profile.height);
    setUnitOfMeasure(profile.unitOfMeasure);
    setDisplaySettings(profile.displaySettings);
    updateLocalSettings({
      width: profile.width,
      height: profile.height,
      unitOfMeasure: profile.unitOfMeasure,
      ...profile.displaySettings,
    });
    if (profile.calibrationContext) {
      localStorage.setItem(
        calibrationContextKey(),
        JSON.stringify(profile.calibrationContext),
      );
    } else {
      localStorage.removeItem(calibrationContextKey());
    }
    setIsCalibrating(true);
  }, []);

  const calibrationTools = useCalibrationTools({
    live: {
      points,
      width: widthInput,
      height: heightInput,
      unitOfMeasure,
      displaySettings,
    },
    ready: calibrationLoaded,
    isCalibrating,
    applyProfile,
  });

  // Material thickness compensation (shown on the projection when active)
  const thicknessCorrection = useMemo(
    () =>
      getThicknessCorrection(calibrationTools.thickness, {
        x: width / 2,
        y: height / 2,
      }),
    [calibrationTools.thickness, width, height],
  );

  const t = useTranslations("Header");

  // Updates the refined calibration and stores it, with its residual report.
  const updateRefined = useCallback(
    (update: (prev: RefinedCalibration) => RefinedCalibration) => {
      setRefined((prev) => {
        const next = update(prev);
        if (next === prev) return prev;
        const withReport = {
          ...next,
          report: computeResidualReport(next.offsets, next.gridSize),
        };
        localStorage.setItem(
          REFINED_CALIBRATION_KEY,
          JSON.stringify(withReport),
        );
        return withReport;
      });
    },
    [],
  );
  const g = useTranslations("General");
  const mp = useTranslations("MultiProjector");
  const cm = useTranslations("CadMenu");
  const a = useTranslations("Accessibility");

  // 0 means menus never hide on their own (ACC-05)
  const idleTimeout = accessibilitySettings.menuAutoHideSeconds * 1000;

  // Where "centre" actions put things: the table centre, or the centre of the
  // reachable zone in seated / limited-reach mode (ACC-03).
  // With multi-projector tiling, this window's region is offset from the
  // table origin; centres are given in table coordinates.
  const tableOffset = useMemo(
    () => (region ? regionOffsetPt(region, unitOfMeasure) : { x: 0, y: 0 }),
    [region, unitOfMeasure],
  );
  const workingCenter = useMemo(() => {
    const c = getWorkingCenter(
      width,
      height,
      unitOfMeasure,
      accessibilitySettings.reach,
    );
    return { x: c.x + tableOffset.x, y: c.y + tableOffset.y };
  }, [width, height, unitOfMeasure, accessibilitySettings.reach, tableOffset]);
  // MULTI-PROJECTOR: grid space -> screen, with table coordinates (the shared
  // frame) as input. Identical to calibrationTransform when tiling is off.
  const tableShift = useMemo(
    () =>
      region
        ? (() => {
            const o = regionOffsetPt(region, unitOfMeasure);
            return translate({ x: -o.x, y: -o.y });
          })()
        : null,
    [region, unitOfMeasure],
  );
  const effCalibration = useMemo(
    () => windowCalibration(calibrationTransform, tableOffset),
    [tableOffset, calibrationTransform],
  );
  const effPerspective = useMemo(
    () => (tableShift ? inverse(effCalibration) : perspective),
    [tableShift, effCalibration, perspective],
  );
  const effCalibrationRef = useRef(effCalibration);
  effCalibrationRef.current = effCalibration;
  const setEffCalibration = useCallback(
    (v: React.SetStateAction<Matrix>) => {
      const nv = typeof v === "function" ? v(effCalibrationRef.current) : v;
      setCalibrationTransform(tableShift ? nv.mmul(inverse(tableShift)) : nv);
    },
    [tableShift],
  );
  const noopSetPerspective = useCallback(() => {}, []);
  // Magnify and zoom out can't be shared between tiled windows, so the table
  // controls' M and Z do nothing while multi-projector is on.
  const noopSetBoolean = useCallback(
    (
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      _v: React.SetStateAction<boolean>,
    ) => {},
    [],
  );

  const syncRef = useRef<SyncEndpoint | null>(null);
  const [remoteState, setRemoteState] = useState<SyncState | null>(null);
  const remoteStateRef = useRef<SyncState | null>(null);
  const [controllerTransform, setControllerTransform] = useState<Matrix | null>(
    null,
  );
  const fileBytesRef = useRef<{ id: string; payload: FilePayload } | null>(
    null,
  );
  const loadedFileIdRef = useRef<string | null>(null);
  const requestedFileIdRef = useRef<string | null>(null);

  const reachZone = useMemo(
    () =>
      accessibilitySettings.reach.showGuide
        ? getReachZoneGridRect(
            width,
            height,
            unitOfMeasure,
            accessibilitySettings.reach,
          )
        : null,
    [width, height, unitOfMeasure, accessibilitySettings.reach],
  );
  const cs = useTranslations("CalibrationStatus");
  const issueText = useIssueText();
  const statusTextOf = useStatusText();

  const testKit = useMemo(
    () => normalizeTestKitSettings(testKitRaw, unitOfMeasure, width, height),
    [testKitRaw, unitOfMeasure, width, height],
  );
  const setTestKit = useCallback((settings: TestKitSettings) => {
    setTestKitRaw(settings);
    localStorage.setItem("testKit", JSON.stringify(settings));
  }, []);

  const pointsSignature = useMemo(
    () => getCalibrationSignature(points, width, height, unitOfMeasure),
    [points, width, height, unitOfMeasure],
  );
  const verificationStatus = getVerificationStatus(
    verification,
    pointsSignature,
    savedContextSignature ?? "none",
    contextIssues,
  );
  const trueScale = !zoomedOut && !magnifying;

  // Guidance, warnings and teaching mode
  const guidance = useGuidanceSettings();
  const guideProgress = useGuideProgress(file?.name);
  const teaching = useTeaching(file?.name ?? null);
  const [helpOpen, setHelpOpen] = useState(false);
  const toolSettings = useToolSettings();
  const [helpTab, setHelpTab] = useState<GuideTab>("guide");
  const [selectedMatLine, setSelectedMatLine] = useState<Line | null>(null);
  const [svgDpiAssumed, setSvgDpiAssumed] = useState(false);
  const [verifiedFingerprint, setVerifiedFingerprint] = useState<string | null>(
    null,
  );
  const currentFingerprint = calibrationFingerprint(
    points,
    width,
    height,
    unitOfMeasure,
  );
  // Verified either through the guide's quick check or the calibration
  // verification test kit (both reset when the calibration changes).
  const calibrationVerified =
    verifiedFingerprint === currentFingerprint ||
    verificationStatus.state === VerificationState.Verified;

  // Verification is stored in localStorage (so an override stays visible),
  // but a verification only counts in the browser session it was made in.
  function setVerification(record: VerificationRecord) {
    setVerificationState(record);
    localStorage.setItem("calibrationVerification", JSON.stringify(record));
    if (record.verifiedAt !== null) {
      sessionStorage.setItem(
        "calibrationVerifiedSession",
        String(record.verifiedAt),
      );
    }
  }

  function handleMarkVerified() {
    const now = Date.now();
    setVerification(
      markVerified(
        verification,
        pointsSignature,
        savedContextSignature ?? "none",
        now,
      ),
    );
    setLastVerified(now);
    localStorage.setItem("calibrationLastVerified", String(now));
  }

  // "Save window size and continue": the changed context is saved without
  // recalibrating, so the calibration is marked as unverified (and the
  // override is logged) until the user checks it with the test kit.
  function handleContextOverride(issues: ContextIssue[]) {
    const signature = getContextSignature(getSavedCalibrationContext());
    setSavedContextSignature(signature);
    setVerification(markOverridden(verification, signature));
    let log: OverrideLogEntry[] = [];
    try {
      log = JSON.parse(localStorage.getItem("calibrationOverrideLog") ?? "[]");
    } catch (e) {}
    localStorage.setItem(
      "calibrationOverrideLog",
      JSON.stringify(
        appendOverrideLog(Array.isArray(log) ? log : [], {
          at: Date.now(),
          issues: issues.map((i) => i.code),
        }),
      ),
    );
  }

  function setTestKitVisible(visible: boolean) {
    const newSettings = {
      ...displaySettings,
      overlay: { ...displaySettings.overlay, testKit: visible },
    };
    setDisplaySettings(newSettings);
    updateLocalSettings(newSettings);
  }

  useKeyDown(() => {
    if (!isCalibrating) {
      setTestKitVisible(!displaySettings.overlay.testKit);
    }
  }, [KeyCode.KeyT]);

  function setAccessibilitySettings(s: AccessibilitySettings) {
    setAccessibilitySettingsState(s);
    saveAccessibilitySettings(s);
  }

  const svgStyle = {
    filter: filter(magnifying, lineThickness, displaySettings),
  };

  // Set erosions when not magnifying so the user can see text/lines more clearly when magnifying
  function filter(
    magnifying: boolean,
    lineThickness: number,
    settings: DisplaySettings,
  ) {
    const t =
      lineColour && settings.theme === Theme.Dark
        ? lineColourFilter(lineColour)
        : themeFilter(settings, magnifying);
    const thicken = erosionFilter(magnifying ? 0 : lineThickness);
    if (thicken == "none") {
      return t;
    }
    if (t == "none") {
      return thicken;
    }
    return `${thicken} ${t}`;
  }

  // Manage the timeout used for hiding menus when the user hasn't interacted with the site for the specified timeout
  function resetIdle() {
    setIsIdle(false);
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
    }
    timeoutRef.current = null;
    if (idleTimeout > 0) {
      timeoutRef.current = setTimeout(() => {
        setIsIdle(true);
      }, idleTimeout);
    }
  }

  // Create a default calibration grid that fits within the viewport with a bit of a border
  function getDefaultPoints() {
    const { innerWidth, innerHeight } = window;
    const minX = innerWidth * 0.2;
    const minY = innerHeight * 0.2;
    const maxX = innerWidth * 0.8;
    const maxY = innerHeight * 0.8;
    return [
      { x: minX, y: minY },
      { x: maxX, y: minY },
      { x: maxX, y: maxY },
      { x: minX, y: maxY },
    ];
  }

  // Merge new settings (i.e. width x height, theme, overlays) with settings from localStorage
  function updateLocalSettings(newSettings: {}) {
    const settingString = localStorage.getItem("canvasSettings");
    let currSettings = {};
    if (settingString) {
      try {
        currSettings = JSON.parse(settingString);
      } catch (e) {
        currSettings = {};
      }
    }
    const merged = Object.assign({}, currSettings, newSettings);
    localStorage.setItem("canvasSettings", JSON.stringify(merged));
  }

  // CALLBACKS

  // Get the calibration and perspective transform matrices from the user's calibration grid points, width x height, and unit of measure.
  const calibrationCallback = useCallback(() => {
    if (points.length === maxPoints) {
      try {
        const m = getPerspectiveTransformFromPoints(
          points,
          width,
          height,
          getPtDensity(unitOfMeasure),
          false,
        ).mmul(
          correctionInPatternPixels(
            thicknessCorrection.matrix,
            getPtDensity(unitOfMeasure),
          ),
        );

        setCalibrationTransform(m);
        setPerspective(inverse(m));
      } catch (e) {
        setCalibrationTransform(Matrix.identity(3, 3));
        setPerspective(Matrix.identity(3, 3));
        dispatch({ type: "set", points: getDefaultPoints() }); // Fixes #363: on Chrome sometimes the points are set as zeros in localStorage
      }
    }
  }, [points, width, height, unitOfMeasure, thicknessCorrection]);

  // Prevent the user from zooming
  const noZoomRefCallback = useCallback((element: HTMLElement | null) => {
    if (element === null) {
      return;
    }
    element.addEventListener("wheel", (e) => e.ctrlKey && e.preventDefault(), {
      passive: false,
    });
  }, []);

  // If possible, stop the device from going to sleep
  const requestWakeLock = useCallback(async () => {
    if ("wakeLock" in navigator) {
      try {
        await navigator.wakeLock.request("screen");
      } catch (e) {}
    }
  }, []);

  // HANDLERS

  // Save valid calibration grid height in localStorage
  function handleHeightChange(e: ChangeEvent<HTMLInputElement>) {
    const h = sanitizeLengthInput(e.target.value);
    setHeightInput(h);
    if (region && multi.config && multi.profile) {
      if (Number(h) > 0) {
        multi.updateConfig(
          updateRegion(multi.config, multi.profile.id, { height: Number(h) }),
        );
      }
      return;
    }
    updateLocalSettings({ height: h });
  }

  // Save valid calibration grid width in localStorage
  function handleWidthChange(e: ChangeEvent<HTMLInputElement>) {
    const w = sanitizeLengthInput(e.target.value);
    setWidthInput(w);
    if (region && multi.config && multi.profile) {
      if (Number(w) > 0) {
        multi.updateConfig(
          updateRegion(multi.config, multi.profile.id, { width: Number(w) }),
        );
      }
      return;
    }
    updateLocalSettings({ width: w });
  }

  function handleDisplaySettingsChange(newSettings: DisplaySettings) {
    setDisplaySettings(newSettings);
    if (newSettings) {
      updateLocalSettings(newSettings);
    }
  }

  // SVG DPI: use the value saved for this file. Otherwise show the viewer's
  // guess and ask the user to confirm it.
  function handleSvgDpiDetected(dpi: number | null, confident: boolean) {
    if (dpi === null) {
      setSvgDpi(null);
      return;
    }
    const saved = Number(file && localStorage.getItem(`svgDpi:${file.name}`));
    if (isFollower) {
      // Followers never prompt: they use the controller's choice.
      setSvgDpi(remoteStateRef.current?.svgDpi || saved || dpi);
      return;
    }
    setSvgDpiAssumed(!saved && !confident);
    setSvgDpi(saved || dpi);
    setSvgDpiPromptOpen(!saved && !confident);
  }

  function handleSvgDpiChange(dpi: number) {
    setSvgDpi(dpi);
    setSvgDpiAssumed(false);
    setSvgDpiPromptOpen(false);
    if (file) localStorage.setItem(`svgDpi:${file.name}`, String(dpi));
  }

  // Set new file; reset file based state; and if available, load file based state from localStorage
  // CAD import: parse the file, draw it as an SVG at true size, and open that.
  async function loadCadFile(original: File): Promise<void> {
    setCadError(null);
    let parsed: CadParseResult;
    try {
      const text = await original.text();
      const saved = Number(localStorage.getItem(`cadUnits:${original.name}`));
      parsed = parseCad(
        original.name,
        text,
        saved > 0 ? { unitsPerMm: 1 / saved } : {},
      );
      if (saved > 0 && parsed.format !== "hpgl" && !parsed.units) {
        showCad(original.name, parsed, userUnits(saved));
        return;
      }
    } catch (e) {
      setCadError("unreadable");
      return;
    }
    if (parsed.units === null) {
      setCadUnitsPrompt({ fileName: original.name, parsed });
      return;
    }
    showCad(original.name, parsed, parsed.units);
  }

  function showCad(
    fileName: string,
    parsed: CadParseResult,
    units: CadUnits,
    keepState = false,
  ): void {
    const drawing = buildCadDrawing(parsed, units);
    if (!drawing.svg.includes("<g ")) {
      setCadError("empty");
      return;
    }
    setCadUnitsPrompt(null);
    setCadSource({ fileName, parsed, drawing });
    const svgFile = new File([drawing.svg], `${fileName}.svg`, {
      type: "image/svg+xml",
    });
    if (keepState) {
      setFile(svgFile);
      setFileLoadStatus(LoadStatusEnum.LOADING);
    } else {
      openFile(svgFile, { fromCad: true });
    }
  }

  function handleCadUnitsChange(mmPerUnit: number): void {
    if (!cadSource) return;
    const { fileName, parsed } = cadSource;
    localStorage.setItem(`cadUnits:${fileName}`, String(mmPerUnit));
    if (parsed.format === "hpgl") {
      showCad(fileName, parsed, { mmPerUnit, source: "hpgl-user" }, true);
    } else {
      showCad(fileName, parsed, userUnits(mmPerUnit), true);
    }
  }

  // Opens a picked or launched file: CAD files are converted first.
  function openAnyFile(picked: File): void {
    if (isCadFileName(picked.name)) {
      void loadCadFile(picked);
      reenterFullScreen();
    } else {
      openFile(picked);
    }
  }

  function handleFileChange(e: ChangeEvent<HTMLInputElement>): void {
    const { files } = e.target;
    if (files && files[0]) {
      // A file chosen by hand leaves the project (state is keyed by file name).
      setProjectId(null);
      openAnyFile(files[0]);
    }
  }

  // If the user calibrated in full screen, try to go back into full screen after opening the file: some browsers pop users out of full screen when selecting a file
  function reenterFullScreen() {
    const expectedContext = localStorage.getItem(calibrationContextKey());
    if (expectedContext !== null) {
      const expected = JSON.parse(expectedContext) as CalibrationContext;
      try {
        if (expected.fullScreen) {
          fullScreenHandle.enter();
        }
      } catch (e) {}
    }
  }

  /**
   * Set new file; reset file based state; and if available, load file based
   * state from localStorage. `recovered`: reopened after a reload (no user
   * gesture, already saved). `fromCad`: an SVG drawn from a CAD file, which
   * keeps the CAD info and handles full screen itself.
   */
  function openFile(
    newFile: File,
    options: boolean | { recovered?: boolean; fromCad?: boolean } = {},
  ): void {
    const { recovered = false, fromCad = false } =
      typeof options === "boolean" ? { recovered: options } : options;
    const files = [newFile];
    loadedFileIdRef.current = fileIdentity(newFile);

    if (isValidFile(files[0])) {
      if (!fromCad) {
        setCadSource(null);
        setCadUnitsPrompt(null);
        setCadError(null);
      }
      setFile(files[0]);
      workspace.load(files[0].name);
      saveLastSession({ fileName: files[0].name });
      if (!recovered) {
        // Keep a local copy so a reload or crash can reopen it.
        saveLastFile(files[0]).catch((e) =>
          console.error("Could not keep a copy of the file", e),
        );
      }
      setFileLoadStatus(LoadStatusEnum.LOADING);
      setRestoreTransforms(null);
      setZoomedOut(false);
      setMagnifying(false);
      setMeasuring(false);
      setPageCount(0);
      setLayers({});
      setSvgDpi(null);
      setSvgDpiAssumed(false);
      setSvgDpiPromptOpen(false);
      const lineThicknessString = localStorage.getItem(
        `lineThickness:${files[0].name}`,
      );
      if (lineThicknessString !== null) {
        setLineThickness(Number(lineThicknessString));
      } else {
        setLineThickness(0);
      }

      const key = `stitchSettings:${files[0].name ?? "default"}`;
      const stitchSettingsString = localStorage.getItem(key);
      if (stitchSettingsString !== null) {
        const stitchSettings = JSON.parse(stitchSettingsString);
        if (!stitchSettings.lineCount) {
          // Old naming
          stitchSettings.lineCount = stitchSettings.columnCount;
        }
        if (!stitchSettings.lineDirection) {
          // For people who saved stitch settings before Line Direction was an option
          stitchSettings.lineDirection = LineDirection.Column;
        }
        dispatchStitchSettings({ type: "set", stitchSettings });
      } else {
        dispatchStitchSettings({
          type: "set",
          stitchSettings: {
            ...defaultStitchSettings,
            key,
          },
        });
      }

      calibrationCallback();
    }

    if (recovered || fromCad) {
      // Entering full screen needs a user gesture, so don't try after a
      // reload (CAD files already tried when they were picked).
      return;
    }
    reenterFullScreen();
  }

  function handlePointerDown(e: React.PointerEvent) {
    resetIdle();

    // Subtle reminder to enter full screen when calibrating
    if (fullScreenTooltipVisible) {
      setFullScreenTooltipVisible(false);
    }

    // Check if the calibration context (e.g. viewport location, device pixel ratio, etc.) has changed since the last calibration
    // Used to prompt the user if there has been a context change so they can verify that the calibration is still accurate
    if (calibrationValidated) {
      const expectedContext = localStorage.getItem(calibrationContextKey());
      if (expectedContext === null) {
        setCalibrationValidated(false);
      } else {
        const expected = JSON.parse(expectedContext) as CalibrationContext;
        if (
          getIsInvalidatedCalibrationContextWithPointerEvent(
            expected,
            e,
            fullScreenHandle.active,
          )
        ) {
          logCalibrationContextDifferences(expected, fullScreenHandle.active);
          setCalibrationValidated(false);
        }
      }
    }

    setMenusHidden(false);
  }

  function handlePointerMove(e: React.PointerEvent) {
    // Chromebook triggers move after menu hides #268
    if (e.movementX === 0 && e.movementY === 0) {
      return;
    }

    // Show menus when the user interacts with the app
    resetIdle();
    setMenusHidden(false);
  }

  // Reset per-file analysis state when a different file is opened.
  useEffect(() => {
    setLineStyles([]);
    setPickMode(null);
    setPickedStyle(null);
    setScaleCorners([]);
    setScaleCheck(fileName ? loadScaleCheck(fileName) : null);
    setScaleCheckStatus(fileName ? "checking" : "idle");
  }, [fileName]);

  const handleAnalysis = useCallback(
    (analysis: PatternAnalysis) => {
      setLineStyles(analysis.styles);
      if (!fileName) return;
      // A manual check is the user's own measurement: keep it.
      let result = loadScaleCheck(fileName);
      if (result?.source !== "manual") {
        result = analysis.testSquare
          ? {
              ...analysis.testSquare,
              source: "auto",
              date: new Date().toISOString(),
            }
          : null;
        saveScaleCheck(fileName, result);
      }
      setScaleCheck(result);
      setScaleCheckStatus("done");
      // Warn loudly about a scaled file, without changing anything.
      if (result && !isTrueScale(result.error)) {
        setMenuStates({ ...getDefaultMenuStates(), scale: true });
      }
    },
    [fileName],
  );

  const cancelPick = useCallback(() => setPickMode(null), []);

  function handlePick(p: Point, tolerance: number) {
    if (pickMode === "corners") {
      const corners = [...scaleCorners, p];
      setScaleCorners(corners);
      if (corners.length < 2) return;
      setPickMode(null);
      const value = Number(manualValue.replace(",", "."));
      if (!(value > 0) || !fileName) return;
      const result: ScaleCheckResult = {
        ...manualScaleCheck(
          corners[0],
          corners[1],
          patternScaleFactor,
          measurement(value, manualUnit),
        ),
        date: new Date().toISOString(),
      };
      setScaleCheck(result);
      setScaleCheckStatus("done");
      saveScaleCheck(fileName, result);
      return;
    }
    const key = analyzerRef.current?.hitTestStyle(p, tolerance) ?? null;
    setPickedStyle(key);
    if (!key) return;
    if (pickMode === "mySize") {
      dispatchSizeIsolation({
        type: "set-my-size",
        mySize: { kind: "style", key },
        styleKeys: lineStyles.map((s) => s.key),
        layerKeys: [],
      });
      setPickMode(null);
    } else if (pickMode === "toggle") {
      dispatchSizeIsolation({ type: "toggle-style", key });
    }
  }

  // EFFECTS

  // Allow the user to open the file from their file browser, e.g., "Open With"
  useEffect(() => {
    requestWakeLock();
    if ("launchQueue" in window) {
      window.launchQueue.setConsumer(async (launchParams: LaunchParams) => {
        for (const handle of launchParams.files) {
          if (handle.kind == "file") {
            const file = await (handle as FileSystemFileHandle).getFile();
            openAnyFile(file);
            return;
          }
        }
      });
    }
  });

  // The "calibration verified" flag lasts for this browser session
  useEffect(() => {
    setVerifiedFingerprint(sessionStorage.getItem(CALIBRATION_VERIFIED_KEY));
  }, []);

  // B4: "Project" stops and asks while the grid is untouched or the
  // calibration was never checked with a ruler.
  function getProjectBlockReason(): ProjectBlockReason | null {
    let acknowledged = false;
    try {
      acknowledged =
        sessionStorage.getItem(PROJECT_ANYWAY_KEY) === currentFingerprint;
    } catch (e) {}
    return projectBlockReason({
      points,
      defaultPoints: getDefaultPoints(),
      everVerified:
        calibrationVerified ||
        hasEverVerified(localStorage) ||
        (calibrationTools.active?.lastVerifiedAt ?? null) !== null,
      acknowledged,
    });
  }

  function markCalibrationVerified() {
    sessionStorage.setItem(CALIBRATION_VERIFIED_KEY, currentFingerprint);
    setVerifiedFingerprint(currentFingerprint);
    // Also record it in the calibration verification state when allowed.
    if (canMarkVerified(contextIssues, isCalibrating, trueScale)) {
      handleMarkVerified();
    }
  }

  // Set calibration and perspective transforms
  useEffect(() => {
    calibrationCallback();
  }, [points, width, height, unitOfMeasure, calibrationCallback]);

  // Load the calibration points once the multi-projector scope is known (each
  // tiled window keeps its own points).
  useEffect(() => {
    if (!multi.loaded) return;
    const localPoints = localStorage.getItem(pointsStorageKey);
    if (localPoints !== null) {
      dispatch({ type: "set", points: JSON.parse(localPoints) });
    } else {
      dispatch({ type: "set", points: getDefaultPoints() });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [multi.loaded, pointsStorageKey]);

  // Load data from localStorage
  useEffect(() => {
    setLineColour(loadLineColour());
    setAccessibilitySettingsState(loadAccessibilitySettings());
    setControlsConfigState(
      parseControlsConfig(localStorage.getItem(CONTROLS_STORAGE_KEY)),
    );
    setLockedState(localStorage.getItem(LOCK_STORAGE_KEY) === "true");
    const unitPreferencesString = localStorage.getItem(UNIT_PREFERENCES_KEY);
    if (unitPreferencesString !== null) {
      try {
        setUnitPreferences(
          sanitizeUnitPreferences(JSON.parse(unitPreferencesString)),
        );
      } catch (e) {}
    }
    const storedRefined = parseRefinedCalibration(
      localStorage.getItem(REFINED_CALIBRATION_KEY),
    );
    if (storedRefined !== null) {
      setRefined({
        ...storedRefined,
        report: computeResidualReport(
          storedRefined.offsets,
          storedRefined.gridSize,
        ),
      });
    }
    const localSettingString = localStorage.getItem("canvasSettings");
    if (localSettingString !== null) {
      const localSettings = JSON.parse(localSettingString);
      if (isValidDimension(localSettings.height)) {
        setHeightInput(localSettings.height);
      }
      if (isValidDimension(localSettings.width)) {
        setWidthInput(localSettings.width);
      }
      if (localSettings.unitOfMeasure) {
        setUnitOfMeasure(localSettings.unitOfMeasure);
      }
      const isTouchDevice = "ontouchstart" in window;
      if (localSettings.showingMovePad !== undefined) {
        setShowingMovePad(localSettings.showingMovePad);
      } else {
        setShowingMovePad(isTouchDevice);
      }

      const defaults = getDefaultDisplaySettings();
      setDisplaySettings({
        // Merge so options added later get their defaults.
        overlay: { ...defaults.overlay, ...localSettings.overlay },
        theme: Object.values(Theme).includes(localSettings.theme)
          ? localSettings.theme
          : defaults.theme,
        style: sanitizeDisplayStyle(localSettings.style),
      });
    }
    setCalibrationLoaded(true);
  }, []);

  // A pattern digitized from photos is handed over through IndexedDB
  useEffect(() => {
    if (!new URLSearchParams(window.location.search).has("digitized")) return;
    takeHandoff()
      .then((f) => {
        // No user gesture here, so don't try to enter full screen.
        if (f) openFile(f, true);
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Open a project from /calibrate?project=ID (PRJ-01): load its pattern file
  // from IndexedDB and restore the per-file state exactly as it was left.
  const projectLoaded = useRef(false);
  useEffect(() => {
    if (projectLoaded.current) return;
    projectLoaded.current = true;
    const params = new URLSearchParams(window.location.search);
    const id = params.get("project");
    if (!id) return;
    (async () => {
      try {
        const { getProject } = await import("@/_lib/projects/db");
        const { loadFile } = await import("@/_lib/projects/actions");
        const p = await getProject(id);
        if (!p) return;
        const f = await loadFile(p, params.get("file"));
        if (!f) return;
        setProjectId(id);
        // No user gesture here, so don't try to enter full screen.
        openFile(f, true);
      } catch (e) {
        console.error("Could not open project", e);
      }
    })();
  });

  // Crash recovery: reopen the file that was open when the page was closed,
  // and return to projecting if that's what the user was doing.
  useEffect(() => {
    // A project link (/calibrate?project=ID) or a digitized pattern
    // (/calibrate?digitized) opens that file instead.
    const params = new URLSearchParams(window.location.search);
    if (params.get("project") || params.has("digitized")) {
      return;
    }
    const session = readLastSession();
    if (!session?.fileName) {
      return;
    }
    let cancelled = false;
    loadLastFile()
      .then((lastFile) => {
        if (cancelled || !lastFile || lastFile.name !== session.fileName) {
          return;
        }
        recoveringRef.current = true;
        openFile(lastFile, true);
        if (session.projecting) {
          const expectedContext = localStorage.getItem(calibrationContextKey());
          if (expectedContext !== null) {
            const expected = JSON.parse(expectedContext) as CalibrationContext;
            setCalibrationValidated(
              !getIsInvalidatedCalibrationContext(
                expected,
                fullScreenHandle.active,
              ),
            );
          }
          setIsCalibrating(false);
        }
      })
      .catch((e) => console.error("Could not restore the last file", e));
    return () => {
      cancelled = true;
    };
    // Only on first load.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Remember whether the user was projecting, for crash recovery.
  useEffect(() => {
    if (file !== null) {
      saveLastSession({ projecting: !isCalibrating });
    }
  }, [isCalibrating, file]);

  // Show a small notice when a file's previous session was restored.
  useEffect(() => {
    setRestoreToastOpen(workspace.state.restored !== null);
  }, [workspace.state.loadCount, workspace.state.restored]);

  // Undo/redo: Ctrl/Cmd+Z, Ctrl/Cmd+Shift+Z and Ctrl+Y while projecting.
  const { undo, redo } = workspace.historyApi;
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      const command = getHistoryShortcut(e);
      if (command === null || isCalibrating || isTextInput(e.target)) {
        return;
      }
      e.preventDefault();
      setRestoreToastOpen(false);
      if (command === "undo") {
        undo();
      } else {
        redo();
      }
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [isCalibrating, undo, redo]);
  // Detect Safari, which can't use feMorphology in CSS filters.
  const [isSafari, setIsSafari] = useState(false);
  useEffect(() => {
    const ua = navigator.userAgent.toLowerCase();
    setIsSafari(ua.indexOf("safari") != -1 && ua.indexOf("chrome") == -1);
  }, []);

  // Larger UI: menus and the header use rem units, so scale the root font size.
  // Nothing projected at true scale uses rem units.
  const uiScale = displaySettings.style.uiScale;
  useEffect(() => {
    const root = document.documentElement;
    const previous = root.style.fontSize;
    root.style.fontSize = uiScale > 1 ? `${uiScale * 100}%` : "";
    return () => {
      root.style.fontSize = previous;
    };
  }, [uiScale]);

  // Load verification state and test kit settings
  useEffect(() => {
    let record = parseVerificationRecord(
      localStorage.getItem("calibrationVerification"),
    );
    if (
      record.verifiedAt !== null &&
      sessionStorage.getItem("calibrationVerifiedSession") !==
        String(record.verifiedAt)
    ) {
      // Verified in an earlier session: not verified this session.
      record = { ...record, verifiedAt: null, resetReason: null };
    }
    setVerificationState(record);
    const last = Number(localStorage.getItem("calibrationLastVerified"));
    setLastVerified(last > 0 ? last : null);
    try {
      setTestKitRaw(JSON.parse(localStorage.getItem("testKit") ?? "null"));
    } catch (e) {}
    // Only enables the Window Management API if permission was granted
    // before: it never prompts without a user action.
    enableScreenDetails(false).then(setScreenDetailsStatus);
  }, []);

  const setSeamCheck = useCallback((on: boolean) => {
    setSeamCheckState(on);
    syncRef.current?.sendSeam(on);
  }, []);

  // The unit of the shared table frame wins while multi-projector is on.
  useEffect(() => {
    if (multi.active && multi.config && multi.config.unit !== unitOfMeasure) {
      setUnitOfMeasure(multi.config.unit);
    }
  }, [multi.active, multi.config, unitOfMeasure]);

  // Keep the width/height inputs in step with the region.
  useEffect(() => {
    if (region) {
      setWidthInput(String(region.width));
      setHeightInput(String(region.height));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [region?.width, region?.height]);

  // MULTI-PROJECTOR SYNC

  const remoteTransform = useMemo(
    () =>
      remoteState ? Matrix.from1DArray(3, 3, remoteState.transform) : null,
    [remoteState],
  );
  const throttledSend = useMemo(
    () => createThrottle<SyncState>((st) => syncRef.current?.sendState(st), 40),
    [],
  );
  const stateToSend = useRef<(() => SyncState | null) | null>(null);
  const fileRef = useRef<File | null>(null);
  fileRef.current = file;

  // Open the channel, and say hello so the controller sends what we're missing.
  useEffect(() => {
    if (
      !multi.active ||
      !multi.scope ||
      typeof BroadcastChannel === "undefined"
    )
      return;
    const isController = multi.scope.isController;
    const sendFile = async (wanted?: string) => {
      const f = fileRef.current;
      if (!f) return;
      const id = fileIdentity(f);
      if (wanted && wanted !== id) return;
      if (fileBytesRef.current?.id !== id) {
        const buffer = await f.arrayBuffer();
        fileBytesRef.current = {
          id,
          payload: {
            fileId: id,
            name: f.name,
            type: f.type,
            lastModified: f.lastModified,
            buffer,
          },
        };
      }
      syncRef.current?.sendFile(fileBytesRef.current.payload);
    };
    const ep = new SyncEndpoint(
      new BroadcastChannel(SYNC_CHANNEL_NAME),
      newWindowId(),
      isController,
      {
        onHello: () => {
          sendFile().then(() => {
            const st = stateToSend.current?.();
            if (st) syncRef.current?.sendState(st);
          });
        },
        onNeedFile: (id) => void sendFile(id),
        onState: (st) => {
          remoteStateRef.current = st;
          setRemoteState(st);
        },
        onFile: (payload) => {
          if (loadedFileIdRef.current === payload.fileId) return;
          const f = new File([payload.buffer], payload.name, {
            type: payload.type,
            lastModified: payload.lastModified,
          });
          // No user gesture, and not a file to keep a recovery copy of.
          openFile(f, true);
        },
        onSeam: setSeamCheckState,
      },
    );
    syncRef.current = ep;
    if (!isController) ep.hello(multi.scope.profileId);
    else {
      // A controller that was reloaded tells followers to look again.
      const st = stateToSend.current?.();
      if (st) ep.sendState(st);
    }
    return () => {
      ep.close();
      syncRef.current = null;
    };
    // openFile only uses stable setters and refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [multi.active, multi.scope?.isController, multi.scope?.profileId]);

  // Controller: publish state whenever something that followers show changes.
  useEffect(() => {
    if (!multi.active || isFollower || controllerTransform === null) return;
    const visible = Object.entries(layers)
      .filter(([, l]) => l.visible)
      .map(([k]) => k);
    const build = (): SyncState => ({
      fileId: file ? fileIdentity(file) : null,
      transform: controllerTransform.to1DArray(),
      stitchSettings,
      visibleLayers: Object.keys(layers).length > 0 ? visible : null,
      theme: displaySettings.theme,
      overlay: displaySettings.overlay,
      patternScale,
      lineThickness,
      svgDpi,
      seamCheck,
    });
    stateToSend.current = build;
    // Send the file first so it is on its way before state names it.
    if (file && fileBytesRef.current?.id !== fileIdentity(file)) {
      file.arrayBuffer().then((buffer) => {
        const id = fileIdentity(file);
        fileBytesRef.current = {
          id,
          payload: {
            fileId: id,
            name: file.name,
            type: file.type,
            lastModified: file.lastModified,
            buffer,
          },
        };
        syncRef.current?.sendFile(fileBytesRef.current.payload);
        throttledSend(build());
      });
    } else {
      throttledSend(build());
    }
  }, [
    multi.active,
    isFollower,
    controllerTransform,
    file,
    stitchSettings,
    layers,
    displaySettings,
    patternScale,
    lineThickness,
    svgDpi,
    seamCheck,
    throttledSend,
  ]);

  // Follower: apply what the controller sent.
  useEffect(() => {
    if (!isFollower || !remoteState) return;
    const same = (a: unknown, b: unknown) =>
      JSON.stringify(a) === JSON.stringify(b);
    setDisplaySettings((prev) =>
      prev.theme === remoteState.theme &&
      same(prev.overlay, remoteState.overlay)
        ? prev
        : {
            ...prev,
            theme: remoteState.theme as Theme,
            overlay: remoteState.overlay as DisplaySettings["overlay"],
          },
    );
    if (remoteState.fileId === null && fileRef.current) {
      loadedFileIdRef.current = null;
      setFile(null);
    }
    if (
      remoteState.fileId !== null &&
      loadedFileIdRef.current !== remoteState.fileId &&
      requestedFileIdRef.current !== remoteState.fileId
    ) {
      const wanted = remoteState.fileId;
      requestedFileIdRef.current = wanted;
      setTimeout(() => {
        if (loadedFileIdRef.current !== wanted)
          syncRef.current?.needFile(wanted);
      }, 1500);
    }
    dispatchPatternScaleAction({
      type: "set",
      scale: remoteState.patternScale,
    });
    setLineThickness(remoteState.lineThickness);
    if (remoteState.svgDpi) setSvgDpi(remoteState.svgDpi);
    setSeamCheckState(remoteState.seamCheck);
    if (
      fileLoadStatus !== LoadStatusEnum.LOADING &&
      remoteState.stitchSettings &&
      loadedFileIdRef.current === remoteState.fileId
    ) {
      dispatchStitchSettings({
        type: "set",
        stitchSettings: remoteState.stitchSettings as StitchSettings,
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isFollower, remoteState, fileLoadStatus]);

  useEffect(() => {
    if (!isFollower || !remoteState?.visibleLayers) return;
    const keys = Object.keys(layers);
    if (keys.length === 0) return;
    const want = new Set(remoteState.visibleLayers);
    const differs = keys.some((k) => layers[k].visible !== want.has(k));
    if (differs) {
      dispatchLayersAction({ type: "update-visibility", visibleLayers: want });
    }
  }, [isFollower, remoteState, layers, dispatchLayersAction]);

  // Windows opened with &fs=1 go full screen on the first click or key press
  // (browsers require a gesture).
  useEffect(() => {
    if (!isFollower || !/[?&]fs=1/.test(window.location.search)) return;
    const go = () => {
      try {
        fullScreenHandle.enter();
      } catch (e) {}
      window.removeEventListener("pointerdown", go);
    };
    window.addEventListener("pointerdown", go);
    return () => window.removeEventListener("pointerdown", go);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isFollower]);

  // Set button color style based on URL: blue for the beta site and gray for old site
  useEffect(() => {
    const s = window.location.host.split(".")[0];
    if (s.localeCompare("beta") === 0) {
      setButtonColor(ButtonColor.BLUE);
    }
    if (s.localeCompare("old") === 0) {
      setButtonColor(ButtonColor.GRAY);
    }
  }, []);

  // Show a helpful error message when there is a client side error
  useEffect(() => {
    window.addEventListener("error", (e) => {
      setErrorMessage(
        `${navigator.userAgent}|${e.filename}:${e.lineno}:${e.colno}:${e.message}`,
      );
      e.preventDefault();
    });
  }, []);

  // Show a calibration warning when the calibration context is different than what was calibrated in
  useEffect(() => {
    const projectingWithInvalidContext =
      !isCalibrating && !calibrationValidated;
    setShowCalibrationAlert(projectingWithInvalidContext);
  }, [isCalibrating, calibrationValidated]);

  // Watch the display context: explain what changed since calibrating (CAL-10)
  useEffect(() => {
    function check() {
      const saved = getSavedCalibrationContext();
      const issues = diagnoseCalibrationContext(
        saved,
        getCalibrationContext(fullScreenHandle.active),
      );
      setContextIssues((prev) =>
        JSON.stringify(prev) === JSON.stringify(issues) ? prev : issues,
      );
      setSavedContextSignature(getContextSignature(saved));
    }
    check();
    const interval = setInterval(check, 500);
    return () => clearInterval(interval);
  }, [fullScreenHandle.active]);

  // Reset verification when the calibration or the display context changes
  useEffect(() => {
    if (points.length !== 4 || savedContextSignature === null) return;
    const next = reconcileVerification(
      verification,
      pointsSignature,
      savedContextSignature,
      contextIssues,
    );
    if (next !== verification) {
      setVerificationState(next);
      localStorage.setItem("calibrationVerification", JSON.stringify(next));
    }
  }, [
    points.length,
    pointsSignature,
    savedContextSignature,
    contextIssues,
    verification,
  ]);

  // Hide menus after a timeout as long ad they aren't calibrating, zoomed out, haven't loaded a file yet or are in the process of loading a file
  useEffect(() => {
    setMenusHidden(
      isIdle &&
        !isCalibrating &&
        !zoomedOut &&
        file !== null &&
        fileLoadStatus !== LoadStatusEnum.LOADING,
    );
  }, [isIdle, isCalibrating, zoomedOut, file, fileLoadStatus]);

  // Continually check the calibration context because the user could change the viewport size at any time and ruin their calibration
  useEffect(() => {
    const interval = setInterval(() => {
      const calibrationContext = localStorage.getItem(calibrationContextKey());
      if (calibrationContext === null) {
        if (calibrationValidated) {
          setCalibrationValidated(false);
        }
      } else {
        const expected = JSON.parse(calibrationContext) as CalibrationContext;
        const isInvalid = getIsInvalidatedCalibrationContext(
          expected,
          fullScreenHandle.active,
        );
        if (isInvalid === calibrationValidated) {
          setCalibrationValidated(!isInvalid);
        }
      }
    }, 500);
    return () => {
      clearInterval(interval);
    };
  }, [calibrationValidated, setCalibrationValidated, fullScreenHandle.active]);
  // Apply reduce-motion and large-target settings to the whole document
  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle("reduce-motion", accessibilitySettings.reduceMotion);
    root.classList.toggle("large-targets", accessibilitySettings.largeTargets);
  }, [accessibilitySettings.reduceMotion, accessibilitySettings.largeTargets]);

  // Restart (or stop) the menu auto-hide timer when its setting changes
  useEffect(() => {
    resetIdle();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idleTimeout]);

  // Keyboard use counts as activity: bring the menus back so focus is visible
  useEffect(() => {
    function handleKeyDown() {
      resetIdle();
      setMenusHidden(false);
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  });

  // Screen reader announcements for file loading
  const previousLoadStatus = useRef(fileLoadStatus);
  useEffect(() => {
    if (previousLoadStatus.current === fileLoadStatus || !file) {
      previousLoadStatus.current = fileLoadStatus;
      return;
    }
    previousLoadStatus.current = fileLoadStatus;
    if (fileLoadStatus === LoadStatusEnum.LOADING) {
      announce(a("fileLoading", { name: file.name }));
    } else if (fileLoadStatus === LoadStatusEnum.SUCCESS) {
      announce(a("fileLoaded", { name: file.name }));
    } else if (fileLoadStatus === LoadStatusEnum.FAILED) {
      announce(a("fileFailed", { name: file.name }));
    }
  }, [fileLoadStatus, file, announce, a]);

  // Announce mode changes (the button text changes too, but focus stays put)
  const firstModeRender = useRef(true);
  useEffect(() => {
    if (firstModeRender.current) {
      firstModeRender.current = false;
      return;
    }
    announce(isCalibrating ? a("calibrating") : a("projecting"));
  }, [isCalibrating, announce, a]);

  const pieceLayoutSignature = useMemo(
    () => layoutSignature({ pageCount, ...stitchSettings }),
    [pageCount, stitchSettings],
  );
  const handleLineThicknessStatus = useCallback(
    (s: React.SetStateAction<LoadStatusEnum>) => {
      setLineThicknessStatus(s);
      setRenderVersion((v) => v + 1);
    },
    [],
  );
  // SVGs have no per-page render callback: re-clip after load and changes.
  useEffect(() => {
    if (fileLoadStatus !== LoadStatusEnum.SUCCESS) return;
    const id = setTimeout(() => setRenderVersion((v) => v + 1), 300);
    return () => clearTimeout(id);
  }, [fileLoadStatus, layers, svgDpi, patternScaleFactor, lineThickness]);

  const dataUrl = useMemo(
    () => (file ? URL.createObjectURL(file) : null),
    [file],
  );

  // Redraw the warped pattern when its pixels may have changed.
  useEffect(() => {
    setContentVersion((v) => v + 1);
  }, [file, layers, svgDpi, patternScaleFactor, lineThickness, fileLoadStatus]);

  // REFINED (MULTI-POINT) CALIBRATION

  const ptDensity = getPtDensity(unitOfMeasure);
  const calibrationWidthPx = width * ptDensity;
  const calibrationHeightPx = height * ptDensity;
  const isConcave = checkIsConcave(points);

  // The 4-corner homography, mat px → screen.
  const baseHomography = useMemo(() => {
    if (points.length !== maxPoints) return null;
    try {
      return getPerspectiveTransformFromPoints(
        points,
        width,
        height,
        ptDensity,
        false,
      );
    } catch (e) {
      return null;
    }
  }, [points, width, height, ptDensity]);

  const warp = useMemo(() => {
    if (!refined.enabled || baseHomography === null || isConcave) return null;
    try {
      return new MeshWarp(
        refined.gridSize,
        calibrationWidthPx,
        calibrationHeightPx,
        refined.offsets,
      );
    } catch (e) {
      return null;
    }
  }, [
    refined.enabled,
    refined.gridSize,
    refined.offsets,
    baseHomography,
    isConcave,
    calibrationWidthPx,
    calibrationHeightPx,
  ]);
  const warpValid = useMemo(() => (warp ? warp.isValid() : true), [warp]);

  // The warp applies whenever the projection is at true scale: not while
  // zoomed out, where the calibration transform is replaced by a fit-to-screen.
  const projectionWarp =
    warp !== null &&
    warpValid &&
    !warpUnsupported &&
    !zoomedOut &&
    (restoreTransforms === null || magnifying)
      ? warp
      : null;
  // With multi-projector tiling, everything projected works in table
  // coordinates: the warp (defined on this window's own grid) is shifted so
  // the table offset is removed before it is applied (see shiftWarp).
  const tableWarp = useMemo(
    () => shiftWarp(projectionWarp, tableOffset),
    [projectionWarp, tableOffset],
  );
  const projection = useMemo(
    () => makeProjection(effCalibration, tableWarp, effPerspective),
    [effCalibration, tableWarp, effPerspective],
  );

  const moveControlPoint = useCallback(
    (index: number, delta: Point) => {
      if (baseHomography === null) return;
      updateRefined((prev) => {
        const offsets = moveControlPointOffsets(
          prev.offsets,
          index,
          delta,
          baseHomography,
          prev.gridSize,
          calibrationWidthPx,
          calibrationHeightPx,
        );
        return offsets === prev.offsets ? prev : { ...prev, offsets };
      });
    },
    [baseHomography, calibrationWidthPx, calibrationHeightPx, updateRefined],
  );

  const refineProps = useMemo(
    () =>
      refined.enabled
        ? {
            gridSize: refined.gridSize,
            offsets: refined.offsets,
            moveControlPoint,
            selected: selectedControlPoint,
            setSelected: setSelectedControlPoint,
            warp,
            valid: warpValid,
            report: refined.report,
            ptDensity,
          }
        : null,
    [
      refined,
      moveControlPoint,
      selectedControlPoint,
      warp,
      warpValid,
      ptDensity,
    ],
  );

  function handleCalibrationModeChange(value: string) {
    if (value === "corners") {
      // Keep the points so switching back restores them.
      updateRefined((prev) => ({ ...prev, enabled: false }));
      return;
    }
    const gridSize = Number(value);
    updateRefined((prev) => ({
      ...prev,
      enabled: true,
      gridSize,
      offsets: resampleOffsets(prev.offsets, prev.gridSize, gridSize),
    }));
    setSelectedControlPoint(nextControlPoint(0, gridSize, 1));
  }

  const calibrationModeControl = (
    <Tooltip description={t("calibrationMode")}>
      <InlineSelect
        handleChange={(e) => handleCalibrationModeChange(e.target.value)}
        id="calibration_mode"
        name="calibration_mode"
        value={refined.enabled ? String(refined.gridSize) : "corners"}
        options={[
          { value: "corners", label: t("calibrationModeCorners") },
          ...CONTROL_GRID_SIZES.map((n) => ({
            value: String(n),
            label: t("calibrationModeGrid", { size: `${n}×${n}` }),
          })),
        ]}
      />
    </Tooltip>
  );

  return (
    <AnnounceProvider value={announce}>
      <main
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        ref={noZoomRefCallback}
        className={`${menusHidden && "cursor-none"} ${isDarkTheme(displaySettings) && "dark"} bg-[color:var(--pp-bg)] w-screen h-screen absolute overflow-hidden touch-none`}
        style={{ "--pp-bg": backgroundColor(displaySettings) } as CSSProperties}
      >
        <div className="bg-[color:var(--pp-bg)] dark:text-white w-screen h-screen ">
          <FullScreen
            handle={fullScreenHandle}
            className="bg-[color:var(--pp-bg)] transition-all duration-500 w-screen h-screen"
          >
            {showCalibrationAlert ? (
              <div
                role="alert"
                className="flex flex-col items-center gap-4 absolute left-1/4 top-1/2 -translate-y-1/2 w-1/2 bg-white dark:bg-black dark:text-white z-[150] p-4 rounded border-2 border-black dark:border-white"
              >
                <WarningIcon ariaLabel="" />
                <p>{t("calibrationAlert")}</p>
                {verificationStatus.invalidIssues.length > 0 && (
                  <ul className="list-disc pl-5 text-sm">
                    {verificationStatus.invalidIssues.map((issue) => (
                      <li key={issue.code}>{issueText(issue)}</li>
                    ))}
                  </ul>
                )}
                <Button
                  className="flex items-center justify-center"
                  onClick={() => toggleFullScreen(fullScreenHandle)}
                >
                  <span className="mr-1 -mt-1.5 w-4 h-4">
                    {fullScreenHandle.active ? (
                      <FullScreenIcon ariaLabel={t("fullscreen")} />
                    ) : (
                      <FullScreenExitIcon ariaLabel={t("fullscreenExit")} />
                    )}
                  </span>
                  {fullScreenHandle.active
                    ? t("fullscreenExit")
                    : t("fullscreen")}
                </Button>
                <p>{t("calibrationAlertContinue")}</p>
              </div>
            ) : null}
            {/* Never pop up a modal on the projection while projecting */}
            <Modal
              open={errorMessage !== null && isCalibrating}
              onClose={() => setErrorMessage(null)}
            >
              <ModalTitle>{g("error")}</ModalTitle>
              <ModalContent>
                <ModalText>{errorMessage}</ModalText>
                <ModalActions>
                  <Button onClick={() => setErrorMessage(null)}>
                    {g("close")}
                  </Button>
                </ModalActions>
              </ModalContent>
            </Modal>
            {isCalibrating && (
              <CalibrationCanvas
                className={`absolute ${visible(isCalibrating)}`}
                points={points}
                dispatch={dispatch}
                width={width}
                height={height}
                isCalibrating={isCalibrating}
                unitOfMeasure={unitOfMeasure}
                unitPreferences={unitPreferences}
                displaySettings={displaySettings}
                corners={corners}
                setCorners={setCorners}
                fullScreenHandle={fullScreenHandle}
                refine={refineProps}
              />
            )}
            {isCalibrating && showingMovePad && (
              <MovementPad
                corners={corners}
                setCorners={setCorners}
                dispatch={dispatch}
                fullScreenHandle={fullScreenHandle}
                onOffset={
                  refined.enabled
                    ? (offset) => moveControlPoint(selectedControlPoint, offset)
                    : undefined
                }
                onNext={
                  refined.enabled
                    ? () =>
                        setSelectedControlPoint((i) =>
                          nextControlPoint(i, refined.gridSize, 1),
                        )
                    : undefined
                }
              />
            )}
            {isCalibrating && refined.enabled && (
              <RefineCalibrationPanel
                gridSize={refined.gridSize}
                report={refined.report}
                unitOfMeasure={unitOfMeasure}
                selected={selectedControlPoint}
                valid={warpValid}
                unsupported={warpUnsupported}
                onPrevious={() =>
                  setSelectedControlPoint((i) =>
                    nextControlPoint(i, refined.gridSize, -1),
                  )
                }
                onNext={() =>
                  setSelectedControlPoint((i) =>
                    nextControlPoint(i, refined.gridSize, 1),
                  )
                }
                onResetPoints={() =>
                  updateRefined((prev) => ({
                    ...prev,
                    offsets: emptyOffsets(prev.gridSize),
                  }))
                }
              />
            )}

            <TileAssemblyProvider fileName={file?.name ?? "default"}>
              <Transformable workspace={workspace}>
                <MultiProjectorBridge
                  role={
                    multi.active
                      ? isFollower
                        ? "follower"
                        : "controller"
                      : null
                  }
                  remoteTransform={remoteTransform}
                  onTransform={setControllerTransform}
                />
                <RemoteHostProvider
                  displaySettings={displaySettings}
                  setDisplaySettings={handleDisplaySettingsChange}
                  magnifying={magnifying}
                  setMagnifying={setMagnifying}
                  zoomedOut={zoomedOut}
                  setZoomedOut={setZoomedOut}
                  isCalibrating={isCalibrating}
                  fileName={file?.name ?? null}
                  width={width}
                  height={height}
                  unitOfMeasure={unitOfMeasure}
                  layoutWidth={layoutWidth}
                  layoutHeight={layoutHeight}
                  lineControlsRef={lineControlsRef}
                  lineSummary={lineSummary}
                  workingCenter={workingCenter}
                  locked={locked}
                >
                  <FabricProvider
                    fileName={file?.name ?? "default"}
                    width={width}
                    height={height}
                    unitOfMeasure={unitOfMeasure}
                    calibrationTransform={effCalibration}
                    perspective={effPerspective}
                    layoutWidth={layoutWidth}
                    layoutHeight={layoutHeight}
                    paused={zoomedOut || magnifying}
                  >
                    <PiecesNicheProvider
                      fileName={file?.name ?? "default"}
                      patternScale={patternScaleFactor}
                      layoutSignature={pieceLayoutSignature}
                      gridCenter={workingCenter}
                      unitOfMeasure={unitOfMeasure}
                      renderVersion={renderVersion}
                      interactionDisabled={
                        isCalibrating ||
                        zoomedOut ||
                        magnifying ||
                        measuring ||
                        layoutProjecting
                      }
                    >
                      <LayoutProvider
                        projecting={layoutProjecting && !isCalibrating}
                        setProjecting={setLayoutProjecting}
                        tableLengthPx={width * getPtDensity(unitOfMeasure)}
                      >
                        <ProjectProvider
                          projectId={projectId}
                          file={file}
                          onOpenFile={(f) => openFile(f)}
                          onProjectCreated={(id) => {
                            setProjectId(id);
                            window.history.replaceState(
                              null,
                              "",
                              `${window.location.pathname}?project=${encodeURIComponent(id)}`,
                            );
                          }}
                        >
                          <ProjectBootstrap />
                          <MeasureCanvas
                            className={visible(!isCalibrating)}
                            perspective={effPerspective}
                            calibrationTransform={effCalibration}
                            unitOfMeasure={unitOfMeasure}
                            unitPreferences={unitPreferences}
                            displaySettings={displaySettings}
                            measureToolsOpen={
                              measureToolsOpen && !isCalibrating
                            }
                            setMeasureToolsOpen={setMeasureToolsOpen}
                            measuring={measuring}
                            setMeasuring={setMeasuring}
                            gridCenter={workingCenter}
                            zoomedOut={zoomedOut}
                            magnifying={magnifying}
                            menusHidden={menusHidden}
                            menuStates={menuStates}
                            file={file}
                            warp={tableWarp}
                            lineMenuContainer={lineMenuContainer}
                            lineMenuHidden={isCalibrating}
                            lineActionsRef={lineActionsRef}
                            lineControlsRef={lineControlsRef}
                            onLinesChange={setLineSummary}
                            onLineStatus={setLineStatus}
                            onSelectedLineChange={setSelectedMatLine}
                          >
                            <PiecesInteraction
                              calibrationTransform={effCalibration}
                            >
                              <LayoutInteraction
                                calibrationTransform={effCalibration}
                              >
                                <Draggable
                                  className={`absolute ${menusHidden && "!cursor-none"} `}
                                  perspective={effPerspective}
                                  isCalibrating={isCalibrating}
                                  unitOfMeasure={unitOfMeasure}
                                  calibrationTransform={effCalibration}
                                  setCalibrationTransform={
                                    tableShift
                                      ? setEffCalibration
                                      : setCalibrationTransform
                                  }
                                  setPerspective={
                                    tableShift
                                      ? noopSetPerspective
                                      : setPerspective
                                  }
                                  magnifying={magnifying}
                                  setMagnifying={setMagnifying}
                                  setRestoreTransforms={setRestoreTransforms}
                                  restoreTransforms={restoreTransforms}
                                  zoomedOut={zoomedOut}
                                  setZoomedOut={setZoomedOut}
                                  layoutWidth={layoutWidth}
                                  layoutHeight={layoutHeight}
                                  calibrationCenter={workingCenter}
                                  menuStates={menuStates}
                                  toMat={projection.toMat}
                                  warpRendering={
                                    projectionWarp
                                      ? {
                                          projection,
                                          calibrationWidthPx,
                                          calibrationHeightPx,
                                          contentVersion,
                                          patternScale: patternScaleFactor,
                                          filter:
                                            file === null ||
                                            file.type === "application/pdf"
                                              ? themeFilter(
                                                  displaySettings.theme,
                                                )
                                              : svgStyle.filter,
                                          onUnsupported: () =>
                                            setWarpUnsupported(true),
                                        }
                                      : null
                                  }
                                >
                                  <PieceSource>
                                    {file === null ||
                                    file.type === "application/pdf" ? (
                                      <PdfViewer
                                        file={file}
                                        setPageCount={setPageCount}
                                        pageCount={pageCount}
                                        setLayers={setLayers}
                                        layers={layers}
                                        setLayoutWidth={setLayoutWidth}
                                        setLayoutHeight={setLayoutHeight}
                                        lineThickness={
                                          // Safari can't thicken in the style filter, so the
                                          // renderer's own thickening adds the style's width.
                                          isSafari &&
                                          displaySettings.theme === Theme.Custom
                                            ? lineThickness +
                                              displaySettings.style.lineWidth
                                            : lineThickness
                                        }
                                        stitchSettings={stitchSettings}
                                        filter={themeFilter(
                                          displaySettings,
                                          magnifying,
                                        )}
                                        dispatchStitchSettings={
                                          dispatchStitchSettings
                                        }
                                        setLineThicknessStatus={
                                          handleLineThicknessStatus
                                        }
                                        setFileLoadStatus={setFileLoadStatus}
                                        magnifying={magnifying}
                                        gridCenter={workingCenter}
                                        patternScale={patternScaleFactor}
                                        setMenuStates={setMenuStates}
                                        onPageRendered={() =>
                                          setContentVersion((v) => v + 1)
                                        }
                                        sizeIsolation={sizeIsolation}
                                        invertedTheme={isDarkTheme(
                                          displaySettings,
                                        )}
                                        onAnalysis={handleAnalysis}
                                        analyzerRef={analyzerRef}
                                      />
                                    ) : (
                                      <SvgViewer
                                        dataUrl={dataUrl ?? ""}
                                        setFileLoadStatus={setFileLoadStatus}
                                        setLayoutWidth={setLayoutWidth}
                                        setLayoutHeight={setLayoutHeight}
                                        setPageCount={setPageCount}
                                        layers={layers}
                                        setLayers={setLayers}
                                        svgStyle={svgStyle}
                                        patternScale={patternScaleFactor}
                                        setMenuStates={setMenuStates}
                                        patternScaleFactor={patternScaleFactor}
                                        svgDpi={svgDpi}
                                        onSvgDpiDetected={handleSvgDpiDetected}
                                        sizeIsolation={sizeIsolation}
                                        invertedTheme={isDarkTheme(
                                          displaySettings,
                                        )}
                                        onAnalysis={handleAnalysis}
                                        analyzerRef={analyzerRef}
                                      />
                                    )}
                                  </PieceSource>
                                  {layoutProjecting && !isCalibrating ? (
                                    <LayoutProjection
                                      theme={displaySettings.theme}
                                    />
                                  ) : (
                                    <>
                                      <PiecesLayer
                                        theme={displaySettings.theme}
                                      />
                                      <NicheLayer
                                        theme={displaySettings.theme}
                                      />
                                    </>
                                  )}
                                </Draggable>
                              </LayoutInteraction>
                            </PiecesInteraction>
                            <OverlayCanvas
                              className={`absolute top-0 pointer-events-none`}
                              points={points}
                              width={width}
                              height={height}
                              unitOfMeasure={unitOfMeasure}
                              displaySettings={displaySettings}
                              calibrationTransform={effCalibration}
                              zoomedOut={zoomedOut}
                              magnifying={magnifying}
                              restoreTransforms={restoreTransforms}
                              patternScale={String(patternScaleFactor)}
                              projection={projection}
                              correction={thicknessCorrection.matrix}
                              reachZone={reachZone}
                            />
                            {!isCalibrating && (
                              <VerificationCanvas
                                points={points}
                                width={width}
                                height={height}
                                displaySettings={displaySettings}
                                showKit={
                                  displaySettings.overlay.testKit &&
                                  !displaySettings.overlay.disabled &&
                                  trueScale
                                }
                                testKit={testKit}
                                setTestKit={setTestKit}
                                dragEnabled={!measuring}
                                statusText={[
                                  cs("size", {
                                    width,
                                    height,
                                    unit: unitOfMeasure.toLocaleLowerCase(),
                                  }),
                                  statusTextOf(verificationStatus),
                                  patternScaleFactor !== 1
                                    ? cs("projectionScale", {
                                        scale: patternScaleFactor.toFixed(2),
                                      })
                                    : null,
                                ]
                                  .filter(Boolean)
                                  .join(" · ")}
                                showStatus={
                                  trueScale &&
                                  ((displaySettings.overlay.calibrationStatus &&
                                    !displaySettings.overlay.disabled) ||
                                    verificationStatus.state ===
                                      VerificationState.Overridden)
                                }
                                statusAlert={
                                  verificationStatus.state ===
                                  VerificationState.Overridden
                                }
                              />
                            )}
                          </MeasureCanvas>
                          {!isCalibrating && (
                            <TeachingLayer
                              teaching={teaching}
                              perspective={effPerspective}
                              calibrationTransform={effCalibration}
                              displaySettings={displaySettings}
                            />
                          )}
                          {!isCalibrating && (
                            <WarningBadges
                              isCalibrating={isCalibrating}
                              hasFile={file !== null}
                              calibrationVerified={calibrationVerified}
                              patternScale={patternScaleFactor}
                              lineThickness={lineThickness}
                              selectedMatLine={
                                measuring ? null : selectedMatLine
                              }
                              svgDpiAssumed={svgDpiAssumed}
                              svgDpi={svgDpi}
                              silenced={guidance.settings.silencedWarnings}
                              silence={guidance.silenceWarning}
                              gridCenter={workingCenter}
                              resetScale={() =>
                                dispatchPatternScaleAction({
                                  type: "set",
                                  scale: "1.00",
                                })
                              }
                              markCalibrationVerified={markCalibrationVerified}
                              openScaleMenu={() =>
                                setMenuStates({
                                  ...getDefaultMenuStates(),
                                  scale: true,
                                })
                              }
                            />
                          )}
                          {!isCalibrating && (
                            <div className={visible(!menusHidden)}>
                              <TeachingToolbar
                                teaching={teaching}
                                hasFile={file !== null}
                                themeColor={strokeColor(displaySettings)}
                              />
                            </div>
                          )}
                          <PatternPicker
                            active={!isCalibrating && pickMode !== null}
                            calibrationTransform={effCalibration}
                            markers={
                              !isCalibrating && menuStates.scale
                                ? scaleCorners
                                : []
                            }
                            markerColor={strokeColor(displaySettings)}
                            onPick={handlePick}
                            onCancel={cancelPick}
                          />
                          {!isCalibrating && (
                            <FabricCanvas
                              displaySettings={displaySettings}
                              zoomedOut={zoomedOut}
                              magnifying={magnifying}
                            />
                          )}
                          {!isCalibrating &&
                            file !== null &&
                            displaySettings.overlay.minimap &&
                            !displaySettings.overlay.disabled &&
                            !zoomedOut &&
                            !magnifying && (
                              <Minimap displaySettings={displaySettings} />
                            )}
                          {displaySettings.style.brightness < 1 && (
                            // Dims everything projected (low-glare mode). Menus stay above it.
                            <div
                              aria-hidden="true"
                              className="absolute inset-0 bg-black pointer-events-none"
                              style={{
                                opacity: 1 - displaySettings.style.brightness,
                              }}
                            />
                          )}

                          <TableControls
                            config={controlsConfig}
                            setConfig={setControlsConfig}
                            locked={locked}
                            setLocked={setLocked}
                            enabled={!controlsOpen && errorMessage === null}
                            isCalibrating={isCalibrating}
                            fileOpen={file !== null}
                            displaySettings={displaySettings}
                            setDisplaySettings={handleDisplaySettingsChange}
                            magnifying={magnifying}
                            setMagnifying={
                              multi.active ? noopSetBoolean : setMagnifying
                            }
                            zoomedOut={zoomedOut}
                            setZoomedOut={
                              multi.active ? noopSetBoolean : setZoomedOut
                            }
                            measuring={measuring}
                            setMeasuring={setMeasuring}
                            calibrationTransform={effCalibration}
                            setRestoreTransforms={setRestoreTransforms}
                            gridCenter={workingCenter}
                            layoutWidth={layoutWidth}
                            layoutHeight={layoutHeight}
                            unitOfMeasure={unitOfMeasure}
                            calibrationWidth={width}
                            calibrationHeight={height}
                            screenPxPerMm={estimateScreenPxPerMm(
                              points,
                              width,
                              height,
                              unitOfMeasure,
                            )}
                            patternScale={patternScaleFactor}
                            lineActionsRef={lineActionsRef}
                            lineStatus={lineStatus}
                          />

                          <div
                            className={`absolute w-screen ${multi.active ? "z-[30]" : ""} [&:has([data-more-open=true])]:z-50 ${visible(!menusHidden)} ${menuStates.nav ? "top-0" : "-top-16"} pointer-events-none`}
                          >
                            <div className="pointer-events-auto">
                              <Header
                                isCalibrating={isCalibrating}
                                setIsCalibrating={setIsCalibrating}
                                widthInput={widthInput}
                                heightInput={heightInput}
                                width={width}
                                height={height}
                                handleHeightChange={handleHeightChange}
                                handleWidthChange={handleWidthChange}
                                handleResetCalibration={() => {
                                  localStorage.setItem(
                                    calibrationContextKey(),
                                    JSON.stringify(
                                      getCalibrationContext(
                                        fullScreenHandle.active,
                                      ),
                                    ),
                                  );
                                  dispatch({
                                    type: "set",
                                    points: getDefaultPoints(),
                                  });
                                  // Resetting also clears the refined control points.
                                  localStorage.removeItem(
                                    REFINED_CALIBRATION_KEY,
                                  );
                                  setRefined(defaultRefinedCalibration());
                                }}
                                handleFileChange={handleFileChange}
                                fullScreenHandle={fullScreenHandle}
                                unitOfMeasure={unitOfMeasure}
                                setUnitOfMeasure={(newUnit) => {
                                  if (multi.active && multi.config) {
                                    multi.updateConfig(
                                      convertConfigUnit(multi.config, newUnit),
                                    );
                                  }
                                  setUnitOfMeasure(newUnit);
                                  updateLocalSettings({
                                    unitOfMeasure: newUnit,
                                  });
                                }}
                                unitPreferences={unitPreferences}
                                setUnitPreferences={(newPreferences) => {
                                  setUnitPreferences(newPreferences);
                                  localStorage.setItem(
                                    UNIT_PREFERENCES_KEY,
                                    JSON.stringify(newPreferences),
                                  );
                                }}
                                measureToolsOpen={measureToolsOpen}
                                setMeasureToolsOpen={setMeasureToolsOpen}
                                displaySettings={displaySettings}
                                setDisplaySettings={handleDisplaySettingsChange}
                                layoutWidth={layoutWidth}
                                layoutHeight={layoutHeight}
                                lineThickness={lineThickness}
                                setLineThickness={(newLineThickness) => {
                                  setLineThickness(newLineThickness);
                                  if (file) {
                                    localStorage.setItem(
                                      `lineThickness:${file.name}`,
                                      String(newLineThickness),
                                    );
                                  }
                                }}
                                setMenuStates={setMenuStates}
                                menuStates={menuStates}
                                measuring={measuring}
                                setMeasuring={setMeasuring}
                                showingMovePad={showingMovePad}
                                setShowingMovePad={(show) => {
                                  setShowingMovePad(show);
                                  updateLocalSettings({ showingMovePad: show });
                                }}
                                setCalibrationValidated={
                                  setCalibrationValidated
                                }
                                fullScreenTooltipVisible={
                                  fullScreenTooltipVisible
                                }
                                magnifying={magnifying}
                                setMagnifying={setMagnifying}
                                zoomedOut={zoomedOut}
                                setZoomedOut={setZoomedOut}
                                fileLoadStatus={fileLoadStatus}
                                lineThicknessStatus={lineThicknessStatus}
                                buttonColor={buttonColor}
                                mailOpen={mailOpen}
                                setMailOpen={setMailOpen}
                                invalidCalibration={checkIsConcave(points)}
                                file={file}
                                workingCenter={workingCenter}
                                accessibilityOpen={accessibilityOpen}
                                setAccessibilityOpen={setAccessibilityOpen}
                                helpOpen={helpOpen}
                                onToggleHelp={() => setHelpOpen(!helpOpen)}
                                teachingActive={teaching.active}
                                onToggleTeaching={() =>
                                  teaching.setActive(!teaching.active)
                                }
                                onVoiceClick={() => setVoiceOpen(true)}
                                multiProjectorActive={multi.active}
                                onOpenMultiProjector={() =>
                                  setPanelOpen(!panelOpen)
                                }
                                voiceListening={voiceListening}
                                onContextOverride={handleContextOverride}
                                getProjectBlockReason={getProjectBlockReason}
                                onProjectAnyway={() => {
                                  try {
                                    sessionStorage.setItem(
                                      PROJECT_ANYWAY_KEY,
                                      currentFingerprint,
                                    );
                                  } catch (e) {}
                                }}
                                onCalibrateNow={() =>
                                  calibrationTools.open("wizard")
                                }
                                toolSettings={toolSettings.settings}
                                onShowAllTools={() => {
                                  setHelpTab("settings");
                                  setHelpOpen(true);
                                }}
                                statusBadge={
                                  <CalibrationStatusBadge
                                    width={width}
                                    height={height}
                                    unitOfMeasure={unitOfMeasure}
                                    status={verificationStatus}
                                    issues={contextIssues}
                                    patternScale={patternScaleFactor}
                                    trueScale={trueScale}
                                    isCalibrating={isCalibrating}
                                    canMarkVerified={canMarkVerified(
                                      contextIssues,
                                      isCalibrating,
                                      trueScale,
                                    )}
                                    onMarkVerified={handleMarkVerified}
                                    lastVerified={lastVerified}
                                    testKitVisible={
                                      displaySettings.overlay.testKit
                                    }
                                    setTestKitVisible={setTestKitVisible}
                                    testKit={testKit}
                                    setTestKit={setTestKit}
                                    screenDetailsStatus={screenDetailsStatus}
                                    onEnableScreenDetails={() =>
                                      enableScreenDetails(true).then(
                                        setScreenDetailsStatus,
                                      )
                                    }
                                  />
                                }
                                calibrationModeControl={calibrationModeControl}
                                calibrationTools={
                                  <CalibrationToolsMenu
                                    tools={calibrationTools}
                                    isCalibrating={isCalibrating}
                                  />
                                }
                                locked={locked}
                                setLocked={setLocked}
                                onOpenControls={() => setControlsOpen(true)}
                              />
                              {isCalibrating && menuStates.nav && (
                                <TroubleshootingButton
                                  isDarkTheme={isDarkTheme(displaySettings)}
                                />
                              )}
                              <MailModal
                                open={mailOpen}
                                setOpen={setMailOpen}
                              />
                              <AccessibilitySettingsModal
                                open={accessibilityOpen}
                                setOpen={setAccessibilityOpen}
                                settings={accessibilitySettings}
                                setSettings={setAccessibilitySettings}
                                unitOfMeasure={unitOfMeasure}
                                gridWidth={width}
                                gridHeight={height}
                              />
                              {errorMessage !== null && !isCalibrating && (
                                <div
                                  role="status"
                                  className="absolute left-2 top-20 max-w-md flex items-start gap-2 bg-white dark:bg-black dark:text-white border border-red-600 rounded p-2 text-xs"
                                >
                                  <span className="break-all">
                                    {g("error")}: {errorMessage}
                                  </span>
                                  <Button
                                    className="!px-2 !py-0.5"
                                    onClick={() => setErrorMessage(null)}
                                  >
                                    {g("close")}
                                  </Button>
                                </div>
                              )}
                            </div>

                            {!isCalibrating && file !== null && (
                              <WarningBanner menusHidden={menusHidden} />
                            )}
                            {!isCalibrating && file !== null && <RecutBar />}
                            {!isCalibrating && file !== null && (
                              <MarkingBar menusHidden={menusHidden} />
                            )}
                            {!isCalibrating && file !== null && (
                              <PieceMenu
                                menusHidden={menusHidden}
                                isCalibrating={isCalibrating}
                              />
                            )}
                            {!isCalibrating && file !== null && !isFollower && (
                              <SideMenu
                                menuStates={menuStates}
                                setMenuStates={setMenuStates}
                                pageCount={pageCount}
                                layers={layers}
                                dispatchLayersAction={dispatchLayersAction}
                                file={file}
                                stitchSettings={stitchSettings}
                                dispatchStitchSettings={dispatchStitchSettings}
                                patternScale={patternScale}
                                dispatchPatternScaleAction={
                                  dispatchPatternScaleAction
                                }
                                svgDpi={svgDpi}
                                setSvgDpi={handleSvgDpiChange}
                                scaleCheckPanel={
                                  <ScaleCheckPanel
                                    result={scaleCheck}
                                    status={scaleCheckStatus}
                                    patternScale={patternScale}
                                    onApplyCorrection={(factor) =>
                                      dispatchPatternScaleAction({
                                        type: "set",
                                        scale: factor.toFixed(4),
                                      })
                                    }
                                    manualValue={manualValue}
                                    setManualValue={setManualValue}
                                    manualUnit={manualUnit}
                                    setManualUnit={setManualUnit}
                                    manualActive={pickMode === "corners"}
                                    cornersClicked={scaleCorners.length}
                                    onStartManual={() => {
                                      setScaleCorners([]);
                                      setPickMode("corners");
                                    }}
                                    onCancelManual={() => {
                                      setScaleCorners([]);
                                      setPickMode(null);
                                    }}
                                  />
                                }
                                sizeMenu={
                                  <SizeMenu
                                    lineStyles={lineStyles}
                                    styleUnit={
                                      file.name
                                        .toLocaleUpperCase()
                                        .endsWith(".SVG")
                                        ? "px"
                                        : "pt"
                                    }
                                    layers={layers}
                                    dispatchLayersAction={dispatchLayersAction}
                                    sizeIsolation={sizeIsolation}
                                    dispatchSizeIsolation={
                                      dispatchSizeIsolation
                                    }
                                    pickMode={pickMode}
                                    setPickMode={setPickMode}
                                    pickedStyle={pickedStyle}
                                  />
                                }
                                toolSettings={toolSettings.settings}
                              />
                            )}
                            <GuidePanel
                              open={helpOpen}
                              setOpen={setHelpOpen}
                              tab={helpTab}
                              setTab={setHelpTab}
                              settings={guidance.settings}
                              setGuideEnabled={guidance.setGuideEnabled}
                              unsilenceWarning={guidance.unsilenceWarning}
                              progress={guideProgress.progress}
                              goToStep={guideProgress.goTo}
                              toggleCheck={guideProgress.toggle}
                              resetProgress={guideProgress.reset}
                              hasFile={file !== null}
                              isCalibrating={isCalibrating}
                              setIsCalibrating={setIsCalibrating}
                              calibrationVerified={calibrationVerified}
                              markCalibrationVerified={markCalibrationVerified}
                              displaySettings={displaySettings}
                              setDisplaySettings={handleDisplaySettingsChange}
                              openLayersMenu={() =>
                                setMenuStates({
                                  ...getDefaultMenuStates(),
                                  layers: true,
                                })
                              }
                              startLineTool={() => setMeasuring(true)}
                              toolSettings={toolSettings.settings}
                              setToolSettings={toolSettings.setSettings}
                            />
                          </div>
                          {/* The line menu renders here so it follows the header and side
                  menu in tab order */}
                          <div ref={setLineMenuContainer} />
                          <IconButton
                            className={`${visible(!menusHidden && !menuStates.nav)} !p-1 m-0 border-2 border-black dark:border-white absolute ${menuStates.nav ? "-top-16" : "top-2"} left-1/4 focus:ring-0`}
                            onClick={() =>
                              setMenuStates({ ...menuStates, nav: true })
                            }
                            ariaLabel={t("menuShow")}
                            aria-expanded={false}
                          >
                            <ExpandMoreIcon ariaLabel="" />
                          </IconButton>
                          {cameraToolsVisible(toolSettings.settings) && (
                            <CameraTools
                              points={points}
                              dispatch={dispatch}
                              width={width}
                              height={height}
                              unitOfMeasure={unitOfMeasure}
                              displaySettings={displaySettings}
                              setDisplaySettings={handleDisplaySettingsChange}
                              lineColour={lineColour}
                              setLineColour={setLineColour}
                              isIdle={isIdle}
                              menusHidden={menusHidden}
                            />
                          )}
                          {!isCalibrating && file !== null && (
                            <NotTrueSizeBanner
                              magnifying={magnifying}
                              zoomedOut={zoomedOut}
                            />
                          )}
                          {!isCalibrating &&
                            restoreToastOpen &&
                            file !== null && (
                              <RestoreToast
                                summary={workspace.state.restored}
                                fileName={file.name}
                                onDismiss={dismissRestoreToast}
                              />
                            )}
                          {!isCalibrating &&
                          fileLoadStatus === LoadStatusEnum.LOADING ? (
                            <LoadingSpinner
                              label={a("fileLoading", {
                                name: file?.name ?? "",
                              })}
                              height={100}
                              width={100}
                              className="absolute left-1/2 top-1/2"
                            />
                          ) : null}
                          {!isCalibrating && file !== null && <LayoutPlanner />}
                        </ProjectProvider>
                      </LayoutProvider>
                    </PiecesNicheProvider>
                  </FabricProvider>
                  <VoiceControl
                    open={voiceOpen}
                    setOpen={setVoiceOpen}
                    onListeningChange={setVoiceListening}
                    isCalibrating={isCalibrating}
                    magnifying={magnifying}
                    setMagnifying={setMagnifying}
                    zoomedOut={zoomedOut}
                    setZoomedOut={setZoomedOut}
                    displaySettings={displaySettings}
                    setDisplaySettings={handleDisplaySettingsChange}
                    unitOfMeasure={unitOfMeasure}
                    width={width}
                    height={height}
                    layoutWidth={layoutWidth}
                    layoutHeight={layoutHeight}
                    lineActionsRef={lineActionsRef}
                    workingCenter={workingCenter}
                    locked={locked}
                  />
                </RemoteHostProvider>
              </Transformable>
            </TileAssemblyProvider>
            {multi.active &&
              multi.config &&
              multi.profile &&
              !isCalibrating && (
                <>
                  {seamCheck && (
                    <SeamCheckCanvas
                      config={multi.config}
                      profile={multi.profile}
                      calibrationTransform={calibrationTransform}
                    />
                  )}
                  <BlendMaskCanvas
                    config={multi.config}
                    profile={multi.profile}
                    perspective={perspective}
                    calibrationTransform={calibrationTransform}
                  />
                </>
              )}
            {multi.active && multi.profile && isCalibrating && (
              <p className="absolute left-2 bottom-2 z-[30] text-sm dark:text-white pointer-events-none">
                {mp("followerBadge", {
                  name: multi.profile.name,
                  role: isFollower ? mp("follower") : mp("controller"),
                })}
              </p>
            )}
            {panelOpen && (
              <MultiProjectorPanel
                config={multi.config}
                updateConfig={multi.updateConfig}
                profileId={multi.scope?.profileId ?? null}
                isController={multi.scope?.isController ?? true}
                unitOfMeasure={unitOfMeasure}
                width={width}
                height={height}
                seamCheck={seamCheck}
                setSeamCheck={setSeamCheck}
                onCalibrate={() => {
                  setIsCalibrating(true);
                  setPanelOpen(false);
                }}
                onClose={() => setPanelOpen(false)}
                buttonColor={buttonColor}
              />
            )}
            {cadSource && !isCalibrating && (
              <CadInfoPanel
                className={`absolute bottom-2 left-2 ${visible(!menusHidden)}`}
                drawing={cadSource.drawing}
                fileName={cadSource.fileName}
                onUnitsChange={handleCadUnitsChange}
              />
            )}
            {cadError && (
              <div
                role="alert"
                className="absolute bottom-2 left-2 px-3 py-1.5 text-sm bg-white dark:bg-black text-black dark:text-white border border-red-600 rounded"
              >
                {cm(cadError as "empty" | "unreadable")}
                <button
                  type="button"
                  className="ml-3 underline"
                  onClick={() => setCadError(null)}
                >
                  OK
                </button>
              </div>
            )}
            <CadUnitsModal
              open={cadUnitsPrompt !== null}
              fileName={cadUnitsPrompt?.fileName ?? ""}
              suggestedMmPerUnit={
                cadUnitsPrompt?.parsed.suggestedMmPerUnit ?? null
              }
              onChoose={(mmPerUnit) => {
                if (!cadUnitsPrompt) return;
                localStorage.setItem(
                  `cadUnits:${cadUnitsPrompt.fileName}`,
                  String(mmPerUnit),
                );
                showCad(
                  cadUnitsPrompt.fileName,
                  cadUnitsPrompt.parsed,
                  userUnits(mmPerUnit),
                );
              }}
              onCancel={() => setCadUnitsPrompt(null)}
            />
            <CalibrationToolsLayer
              tools={calibrationTools}
              points={points}
              dispatch={dispatch}
              width={width}
              height={height}
              widthInput={widthInput}
              heightInput={heightInput}
              handleWidthChange={handleWidthChange}
              handleHeightChange={handleHeightChange}
              unitOfMeasure={unitOfMeasure}
              setUnitOfMeasure={(newUnit) => {
                if (multi.active && multi.config) {
                  multi.updateConfig(convertConfigUnit(multi.config, newUnit));
                }
                setUnitOfMeasure(newUnit);
                updateLocalSettings({ unitOfMeasure: newUnit });
              }}
              displaySettings={displaySettings}
              isCalibrating={isCalibrating}
              setIsCalibrating={setIsCalibrating}
              fullScreenHandle={fullScreenHandle}
              invalidCalibration={checkIsConcave(points)}
              thicknessCorrection={thicknessCorrection}
            />
            <ControlsModal
              open={controlsOpen}
              onClose={() => setControlsOpen(false)}
              config={controlsConfig}
              setConfig={setControlsConfig}
            />
            <SvgDpiModal
              open={svgDpiPromptOpen && svgDpi !== null}
              suggestedDpi={svgDpi ?? 96}
              onChoose={handleSvgDpiChange}
              onClose={() => setSvgDpiPromptOpen(false)}
            />
          </FullScreen>
        </div>
        <Filters style={displaySettings.style} morphology={!isSafari} />
        <LiveRegion message={announcement} />
      </main>
    </AnnounceProvider>
  );
}

interface LastSession {
  fileName?: string;
  projecting?: boolean;
}

const LAST_SESSION_KEY = "lastSession";

function readLastSession(): LastSession | null {
  try {
    const raw = localStorage.getItem(LAST_SESSION_KEY);
    return raw ? (JSON.parse(raw) as LastSession) : null;
  } catch {
    return null;
  }
}

function saveLastSession(update: LastSession) {
  try {
    localStorage.setItem(
      LAST_SESSION_KEY,
      JSON.stringify({ ...readLastSession(), ...update }),
    );
  } catch {}
}

/** Calibration grid dimension (in the calibration unit) from typed text,
 * which may be a fraction such as "24 1/2". Falls back to 1 when invalid. */
function calibrationDimension(input: string, unitOfMeasure: string): number {
  const unit = unitOfMeasure === IN ? "in" : "cm";
  const value = parseLengthAs(input, unit, unit);
  return value !== null && value > 0 ? value : 1;
}

function isValidDimension(input: unknown): input is string {
  if (typeof input !== "string") {
    return false;
  }
  const value = parseLengthAs(input, "in", "in");
  return value !== null && value > 0;
}
