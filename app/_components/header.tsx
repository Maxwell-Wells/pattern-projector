import { calibrationContextKey } from "@/_lib/multi-projector";
import { useTranslations } from "next-intl";
import {
  ChangeEvent,
  Dispatch,
  ReactNode,
  SetStateAction,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { FullScreenHandle } from "react-full-screen";

import InlineInput from "@/_components/inline-input";
import InlineSelect from "@/_components/inline-select";
import DeleteIcon from "@/_icons/delete-icon";
import FlipHorizontalIcon from "@/_icons/flip-horizontal-icon";
import FlipVerticalIcon from "@/_icons/flip-vertical-icon";
import FlipCenterOnIcon from "@/_icons/flip-center-on-icon";
import GridOffIcon from "@/_icons/grid-off-icon";
import GridOnIcon from "@/_icons/grid-on-icon";
import OverlayBorderIcon from "@/_icons/overlay-border-icon";
import OverlayPaperIcon from "@/_icons/overlay-paper-icon";
import InfoIcon from "@/_icons/info-icon";
import HelpIcon from "@/_icons/help-icon";
import BrushIcon from "@/_icons/brush-icon";
import InvertColorIcon from "@/_icons/invert-color-icon";
import InvertColorOffIcon from "@/_icons/invert-color-off-icon";
import PdfIcon from "@/_icons/pdf-icon";
import Rotate90DegreesCWIcon from "@/_icons/rotate-90-degrees-cw-icon";
import {
  DisplaySettings,
  isDarkTheme,
  nextTheme,
  strokeColor,
} from "@/_lib/display-settings";
import { CM, IN } from "@/_lib/unit";
import MultiProjectorIcon from "@/_icons/multi-projector-icon";
import RecenterIcon from "@/_icons/recenter-icon";
import { Point } from "@/_lib/point";
import AccessibilityIcon from "@/_icons/accessibility-icon";
import { visible } from "@/_components/theme/css-functions";
import { IconButton } from "@/_components/buttons/icon-button";
import { DropdownCheckboxIconButton } from "@/_components/buttons/dropdown-checkbox-icon-button";
import Tooltip from "@/_components/tooltip/tooltip";
import ExpandLessIcon from "@/_icons/expand-less-icon";
import LineWeightIcon from "@/_icons/line-weight-icon";
import LockIcon from "@/_icons/lock-icon";
import LockOpenIcon from "@/_icons/lock-open-icon";
import KeyboardIcon from "@/_icons/keyboard-icon";
import { MenuStates } from "@/_lib/menu-states";
import MoveIcon from "@/_icons/move-icon";
import {
  ContextIssue,
  ContextIssueCode,
  ContextIssueSeverity,
  diagnoseCalibrationContext,
  getCalibrationContextUpdatedWithEvent,
  getInvalidatingIssues,
  getIsInvalidatedCalibrationContextWithPointerEvent,
} from "@/_lib/calibration-context";
import { useIssueText } from "./calibration-status-badge";
import TestKitIcon from "@/_icons/test-kit-icon";
import CheckIcon from "@/_icons/check-icon";
import Modal from "./modal/modal";
import { ModalTitle } from "./modal/modal-title";
import { ModalText } from "./modal/modal-text";
import { ModalActions } from "./modal/modal-actions";
import { Button } from "./buttons/button";
import { useHistoryContext } from "@/_hooks/use-transform-context";
import UndoIcon from "@/_icons/undo-icon";
import RedoIcon from "@/_icons/redo-icon";
import { useProjectionActions } from "@/_hooks/use-projection-actions";
import { DropdownIconButton } from "./buttons/dropdown-icon-button";
import MarkAndMeasureIcon from "@/_icons/mark-and-measure-icon";
import FlippedPatternIcon from "@/_icons/flipped-pattern-icon";
import ZoomOutIcon from "@/_icons/zoom-out-icon";
import FullSceenExitIcon from "@/_icons/full-screen-exit-icon";
import FullScreenIcon from "@/_icons/full-screen-icon";
import LoadingSpinner from "@/_icons/loading-spinner";
import { LoadStatusEnum } from "@/_lib/load-status-enum";
import { ButtonStyle, getButtonStyleClasses } from "./theme/styles";
import { ButtonColor, getColorClasses } from "./theme/colors";
import MailIcon from "@/_icons/mail-icon";
import MicIcon from "@/_icons/mic-icon";
import ZoomInIcon from "@/_icons/zoom-in-icon";
import { acceptAttribute } from "@/_lib/is-valid-file";
import { toggleFullScreen } from "@/_lib/full-screen";
import DisplayStyleMenu from "@/_components/display-style-menu";
import UnitPreferencesMenu from "@/_components/menus/unit-preferences-menu";
import { UnitPreferences } from "@/_lib/measure-units";
import SetSquareIcon from "@/_icons/set-square-icon";
import StraightenIcon from "@/_icons/straighten-icon";
import FabricIcon from "@/_icons/fabric-icon";
import { useRemoteHost } from "@/_components/remote/remote-host";
import RemoteIcon from "@/_icons/remote-icon";
import HeaderMoreMenu, { MoreItem } from "@/_components/header-more-menu";
import { ProjectBlockReason } from "@/_lib/projection-readiness";
import TuneIcon from "@/_icons/tune-icon";
import {
  Tool,
  ToolSettings,
  getDefaultToolSettings,
  hiddenOverlayOptions,
  isExperimental,
  toolPlacement,
} from "@/_lib/simple-mode";

export default function Header({
  isCalibrating,
  setIsCalibrating,
  widthInput,
  heightInput,
  handleHeightChange,
  handleWidthChange,
  handleResetCalibration,
  handleFileChange,
  fullScreenHandle,
  unitOfMeasure,
  setUnitOfMeasure,
  unitPreferences,
  setUnitPreferences,
  measureToolsOpen,
  setMeasureToolsOpen,
  displaySettings,
  setDisplaySettings,
  layoutWidth,
  layoutHeight,
  lineThickness,
  setLineThickness,
  measuring,
  setMeasuring,
  menuStates,
  setMenuStates,
  showingMovePad,
  setShowingMovePad,
  setCalibrationValidated,
  fullScreenTooltipVisible,
  magnifying,
  setMagnifying,
  zoomedOut,
  setZoomedOut,
  fileLoadStatus,
  lineThicknessStatus,
  buttonColor,
  mailOpen,
  setMailOpen,
  invalidCalibration,
  file,
  statusBadge,
  onContextOverride,
  calibrationModeControl,
  calibrationTools,
  locked = false,
  setLocked,
  onOpenControls,
  workingCenter,
  accessibilityOpen,
  setAccessibilityOpen,
  helpOpen,
  onToggleHelp,
  teachingActive,
  onToggleTeaching,
  onVoiceClick,
  voiceListening,
  multiProjectorActive = false,
  onOpenMultiProjector,
  getProjectBlockReason,
  onProjectAnyway,
  onCalibrateNow,
  toolSettings = getDefaultToolSettings(),
  onShowAllTools,
}: {
  isCalibrating: boolean;
  setIsCalibrating: Dispatch<SetStateAction<boolean>>;
  widthInput: string;
  heightInput: string;
  width: number;
  height: number;
  handleHeightChange: (e: ChangeEvent<HTMLInputElement>) => void;
  handleWidthChange: (e: ChangeEvent<HTMLInputElement>) => void;
  handleFileChange: (e: ChangeEvent<HTMLInputElement>) => void;
  handleResetCalibration: () => void;
  fullScreenHandle: FullScreenHandle;
  unitOfMeasure: string;
  setUnitOfMeasure: (newUnit: string) => void;
  unitPreferences: UnitPreferences;
  setUnitPreferences: (prefs: UnitPreferences) => void;
  measureToolsOpen: boolean;
  setMeasureToolsOpen: Dispatch<SetStateAction<boolean>>;
  displaySettings: DisplaySettings;
  setDisplaySettings: (newDisplaySettings: DisplaySettings) => void;
  layoutWidth: number;
  layoutHeight: number;
  lineThickness: number;
  setLineThickness: (newThickness: number) => void;
  measuring: boolean;
  setMeasuring: Dispatch<SetStateAction<boolean>>;
  menuStates: MenuStates;
  setMenuStates: Dispatch<SetStateAction<MenuStates>>;
  showingMovePad: boolean;
  setShowingMovePad: Dispatch<SetStateAction<boolean>>;
  setCalibrationValidated: Dispatch<SetStateAction<boolean>>;
  fullScreenTooltipVisible: boolean;
  magnifying: boolean;
  setMagnifying: Dispatch<SetStateAction<boolean>>;
  zoomedOut: boolean;
  setZoomedOut: Dispatch<SetStateAction<boolean>>;
  fileLoadStatus: LoadStatusEnum;
  lineThicknessStatus: LoadStatusEnum;
  buttonColor: ButtonColor;
  mailOpen: boolean;
  setMailOpen: Dispatch<SetStateAction<boolean>>;
  invalidCalibration: boolean;
  file: File | null;
  statusBadge?: ReactNode;
  onContextOverride?: (issues: ContextIssue[]) => void;
  /** Control for choosing 4-corner or refined (multi-point) calibration. */
  calibrationModeControl?: ReactNode;
  calibrationTools?: ReactNode;
  locked?: boolean;
  setLocked?: (locked: boolean) => void;
  onOpenControls?: () => void;
  /** Table centre, or reach-zone centre in limited-reach mode */
  workingCenter: Point;
  accessibilityOpen: boolean;
  setAccessibilityOpen: (open: boolean) => void;
  helpOpen: boolean;
  onToggleHelp: () => void;
  teachingActive: boolean;
  onToggleTeaching: () => void;
  onVoiceClick: () => void;
  voiceListening: boolean;
  /** Multi-projector tiling is on for this window (magnify and zoom out are off). */
  multiProjectorActive?: boolean;
  onOpenMultiProjector?: () => void;
  /** Why "Project" should stop and ask first (uncalibrated or never checked). */
  getProjectBlockReason?: () => ProjectBlockReason | null;
  onProjectAnyway?: () => void;
  onCalibrateNow?: () => void;
  /** Simple mode decides which tools are shown and where. */
  toolSettings?: ToolSettings;
  /** Opens Help → Settings, where simple mode is switched off. */
  onShowAllTools?: () => void;
}) {
  const [calibrationAlert, setCalibrationAlert] = useState("");
  const [alertIssues, setAlertIssues] = useState<ContextIssue[]>([]);
  const [blockReason, setBlockReason] = useState<ProjectBlockReason | null>(
    null,
  );
  const pc = useTranslations("ProjectCheck");
  const place = (tool: Tool) => toolPlacement(tool, toolSettings);
  const inMore = (tool: Tool) => place(tool) === "more";
  const inHeader = (tool: Tool) => place(tool) === "header";
  const label = (tool: Tool, text: string) =>
    isExperimental(tool) ? `${text} ${t("experimentalTag")}` : text;
  const issueText = useIssueText();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const mailRead = useRef(true);
  const history = useHistoryContext();
  const t = useTranslations("Header");
  const a = useTranslations("Accessibility");
  const ds = useTranslations("DisplayStyle");
  const up = useTranslations("UnitPreferences");
  const ct = useTranslations("CalibrationTools");
  const remote = useRemoteHost();

  const fileInputClassNames = useMemo(() => {
    if (!isCalibrating && fileLoadStatus === LoadStatusEnum.LOADING) {
      return "outline-gray-50 !text-gray-50 !bg-gray-500";
    }
  }, [isCalibrating, fileLoadStatus]);

  function saveContextAndProject(e: React.MouseEvent<HTMLButtonElement>) {
    const current = getCalibrationContextUpdatedWithEvent(
      e,
      fullScreenHandle.active,
    );
    localStorage.setItem(calibrationContextKey(), JSON.stringify(current));
    setCalibrationValidated(true);
    setIsCalibrating(false);

    if (file === null && fileInputRef.current !== null) {
      fileInputRef.current.click();
    }
  }

  function handleCalibrateProjectButtonClick(
    e: React.PointerEvent<HTMLButtonElement>,
  ) {
    if (isCalibrating) {
      if (!invalidCalibration) {
        const reason = getProjectBlockReason?.() ?? null;
        if (reason !== null) {
          setBlockReason(reason);
          return;
        }
      }
      projectAfterChecks(e);
    } else {
      // go to calibration.
      setIsCalibrating(true);
    }
  }

  function projectAfterChecks(e: React.PointerEvent<HTMLButtonElement>) {
    const expectedContext = localStorage.getItem(calibrationContextKey());
    if (invalidCalibration) {
      setCalibrationAlert(t("invalidCalibration"));
    } else if (expectedContext) {
      const expected = JSON.parse(expectedContext);
      if (
        getIsInvalidatedCalibrationContextWithPointerEvent(
          expected,
          e,
          fullScreenHandle.active,
          true,
        )
      ) {
        // Explain what changed, and give the user a chance to recalibrate
        // or continue (which marks the calibration as unverified).
        const issues = getInvalidatingIssues(
          diagnoseCalibrationContext(
            expected,
            getCalibrationContextUpdatedWithEvent(e, fullScreenHandle.active),
          ),
        );
        setAlertIssues(
          issues.length > 0
            ? issues
            : [
                {
                  code: ContextIssueCode.WindowMoved,
                  severity: ContextIssueSeverity.Invalid,
                },
              ],
        );
        setCalibrationAlert(t("calibrationAlertContinue"));
      } else {
        saveContextAndProject(e);
      }
    } else {
      saveContextAndProject(e);
    }
  }

  // The header always passes the working centre, so width/height (used only
  // for the calibration-centre fallback) are not needed here.
  const actions = useProjectionActions({
    width: 0,
    height: 0,
    unitOfMeasure,
    layoutWidth,
    layoutHeight,
    center: workingCenter,
  });
  const handleRotate90 = actions.rotate90;
  const handleFlipHorizontal = actions.flipHorizontal;
  const handleFlipVertical = actions.flipVertical;

  const handleOpenMail = () => {
    setMailOpen(true);
    localStorage.setItem("mailRead", Date.now().toString());
  };

  const overlayOptions = {
    disabled: {
      icon: <GridOffIcon ariaLabel={t("overlayOptionDisabled")} />,
      text: t("overlayOptionDisabled"),
    },
    grid: {
      icon: <GridOnIcon ariaLabel={t("overlayOptionGrid")} />,
      text: t("overlayOptionGrid"),
    },
    border: {
      icon: <OverlayBorderIcon ariaLabel={t("overlayOptionBorder")} />,
      text: t("overlayOptionBorder"),
    },
    paper: {
      icon: <OverlayPaperIcon ariaLabel={t("overlayOptionPaper")} />,
      text: t("overlayOptionPaper"),
    },
    flipLines: {
      icon: <FlipCenterOnIcon ariaLabel={t("overlayOptionFliplines")} />,
      text: t("overlayOptionFliplines"),
    },
    flippedPattern: {
      icon: <FlippedPatternIcon ariaLabel={t("overlayOptionFlippedPattern")} />,
      text: t("overlayOptionFlippedPattern"),
    },
    testKit: {
      icon: <TestKitIcon ariaLabel={t("overlayOptionTestKit")} />,
      text: t("overlayOptionTestKit"),
    },
    calibrationStatus: {
      icon: <CheckIcon ariaLabel={t("overlayOptionCalibrationStatus")} />,
      text: t("overlayOptionCalibrationStatus"),
    },
    guides: {
      icon: <StraightenIcon ariaLabel={t("overlayOptionGuides")} />,
      text: t("overlayOptionGuides"),
    },
    minimap: {
      icon: <FabricIcon ariaLabel={t("overlayOptionMinimap")} />,
      text: t("overlayOptionMinimap"),
    },
  };

  const hiddenOverlays = hiddenOverlayOptions(toolSettings);
  const shownOverlayOptions = Object.fromEntries(
    Object.entries(overlayOptions).filter(
      ([key]) => !hiddenOverlays.includes(key),
    ),
  ) as typeof overlayOptions;

  const lineThicknessOptions = [
    {
      text: "0px",
      value: 0,
    },
    {
      text: "1px",
      value: 1,
    },
    {
      text: "2px",
      value: 2,
    },
    {
      text: "3px",
      value: 3,
    },
    {
      text: "4px",
      value: 4,
    },
    {
      text: "5px",
      value: 5,
    },
    {
      text: "6px",
      value: 6,
    },
    {
      text: "7px",
      value: 7,
    },
  ];

  useEffect(() => {
    const mailReadDate = localStorage.getItem("mailRead");
    if (mailReadDate) {
      const mailReadTime = parseInt(mailReadDate);
      const lastReleaseDate = new Date("2025-04-22").getTime();
      // If mail was read after the last release date, style mail as read.
      if (mailReadTime > lastReleaseDate) {
        mailRead.current = true;
      } else {
        mailRead.current = false;
      }
    } else {
      mailRead.current = false;
    }
  }, [mailOpen]);

  const magnifyButton = (
    <IconButton
      onClick={() => setMagnifying(!magnifying)}
      active={magnifying}
      disabled={zoomedOut || locked || multiProjectorActive}
      ariaLabel={t("magnify")}
      ariaPressed={magnifying}
    >
      <ZoomInIcon ariaLabel="" />
    </IconButton>
  );
  const zoomOutButton = (
    <IconButton
      onClick={() => setZoomedOut(!zoomedOut)}
      active={zoomedOut}
      disabled={magnifying || locked || multiProjectorActive}
      ariaLabel={t("zoomOut")}
      ariaPressed={zoomedOut}
    >
      <ZoomOutIcon ariaLabel="" />
    </IconButton>
  );
  const measureToolsButton = (
    <IconButton
      onClick={() => setMeasureToolsOpen(!measureToolsOpen)}
      active={measureToolsOpen}
      disabled={magnifying}
      ariaLabel={t("measureTools")}
      ariaPressed={measureToolsOpen}
    >
      <SetSquareIcon ariaLabel="" />
    </IconButton>
  );

  const measureButton = (
    <IconButton
      onClick={() => setMeasuring(!measuring)}
      active={measuring}
      disabled={magnifying || locked}
      ariaLabel={t("measure")}
      ariaPressed={measuring}
    >
      <MarkAndMeasureIcon ariaLabel="" />
    </IconButton>
  );
  // Invert colours is the first thing projector sewists reach for, so it
  // lives in the header (the I key also works).
  const invertButton = (
    <IconButton
      ariaLabel={`${t("invertColor")}: ${displaySettings.theme}`}
      onClick={() => {
        setDisplaySettings({
          ...displaySettings,
          theme: nextTheme(displaySettings.theme),
        });
      }}
    >
      {isDarkTheme(displaySettings) ? (
        <InvertColorIcon fill={strokeColor(displaySettings)} ariaLabel="" />
      ) : (
        <InvertColorOffIcon ariaLabel="" />
      )}
    </IconButton>
  );

  // Keyboard shortcuts (H, V, C, R, L, M, Z, …) are handled by the
  // remappable table controls; see _lib/table-controls.ts.

  return (
    <>
      <Modal
        open={calibrationAlert.length > 0}
        onClose={() => setCalibrationAlert("")}
      >
        <ModalTitle>{t("calibrationAlertTitle")}</ModalTitle>
        <ModalText>{calibrationAlert}</ModalText>
        {!invalidCalibration && alertIssues.length > 0 && (
          <ul className="list-disc pl-5 text-sm">
            {alertIssues.map((issue) => (
              <li key={issue.code}>{issueText(issue)}</li>
            ))}
          </ul>
        )}
        <ModalActions>
          {invalidCalibration ? (
            <Button
              onClick={() => {
                handleResetCalibration();
                setCalibrationAlert("");
              }}
            >
              <DeleteIcon ariaLabel={t("delete")} />
              {t("delete")}
            </Button>
          ) : (
            <>
              <Button
                onClick={(e) => {
                  saveContextAndProject(e);
                  onContextOverride?.(alertIssues);
                  setCalibrationAlert("");
                }}
              >
                {t("continue")}
              </Button>
              <Button
                onClick={() => {
                  setIsCalibrating(true);
                  setCalibrationAlert("");
                }}
              >
                {t("checkCalibration")}
              </Button>
            </>
          )}
        </ModalActions>
      </Modal>
      <Modal open={blockReason !== null} onClose={() => setBlockReason(null)}>
        <ModalTitle>{pc("title")}</ModalTitle>
        <ModalText>
          {blockReason === "notVerified"
            ? pc("notVerified")
            : pc("notCalibrated")}
        </ModalText>
        <ModalActions>
          <Button
            onClick={(e) => {
              setBlockReason(null);
              onProjectAnyway?.();
              // A click is a PointerEvent in every browser that runs this.
              projectAfterChecks(
                e as unknown as React.PointerEvent<HTMLButtonElement>,
              );
            }}
          >
            {pc("projectAnyway")}
          </Button>
          <Button
            style={ButtonStyle.FILLED}
            onClick={() => {
              setBlockReason(null);
              onCalibrateNow?.();
            }}
          >
            {pc("calibrateNow")}
          </Button>
        </ModalActions>
      </Modal>
      <header
        className={`${menuStates.nav ? "visible" : "invisible"} relative z-10 [&:has([data-more-open=true])]:z-50 bg-opacity-60 dark:bg-opacity-50 bg-white dark:bg-black left-0 w-full border-b dark:border-gray-700 transition-all duration-500 h-16 flex items-center ${menuStates.nav ? "translate-y-0" : "-translate-y-16"}`}
      >
        <nav
          className="flex items-center justify-between gap-2 px-2 lg:px-4 w-full min-w-0"
          aria-label="Global"
        >
          <div className="flex items-center gap-1 min-w-0">
            <Tooltip
              className={visible(isCalibrating || fullScreenHandle.active)}
              description={
                fullScreenHandle.active ? t("fullscreenExit") : t("fullscreen")
              }
              visible={fullScreenTooltipVisible}
            >
              <IconButton
                onClick={() => toggleFullScreen(fullScreenHandle)}
                ariaLabel={
                  fullScreenHandle.active
                    ? t("fullscreenExit")
                    : t("fullscreen")
                }
              >
                {fullScreenHandle.active ? (
                  <FullScreenIcon ariaLabel="" />
                ) : (
                  <FullSceenExitIcon ariaLabel="" />
                )}
              </IconButton>
            </Tooltip>
            <Tooltip
              description={t("menuHide")}
              className={visible(isCalibrating)}
            >
              <IconButton
                className={`!p-1 border-2 border-black dark:border-white`}
                onClick={() => setMenuStates({ ...menuStates, nav: false })}
                ariaLabel={t("menuHide")}
                aria-expanded={true}
              >
                <ExpandLessIcon ariaLabel="" />
              </IconButton>
            </Tooltip>
            <HeaderMoreMenu
              label={t("moreTools")}
              indicator={
                multiProjectorActive ||
                teachingActive ||
                voiceListening ||
                remote.peers > 0
              }
            >
              {onOpenMultiProjector && inMore("multiProjector") && (
                <MoreItem
                  label={label("multiProjector", t("multiProjector"))}
                  closes
                >
                  <IconButton
                    onClick={onOpenMultiProjector}
                    active={multiProjectorActive}
                    ariaLabel={t("multiProjector")}
                    ariaPressed={multiProjectorActive}
                  >
                    <MultiProjectorIcon ariaLabel="" />
                  </IconButton>
                </MoreItem>
              )}
              <MoreItem label={ds("title")}>
                <DisplayStyleMenu
                  displaySettings={displaySettings}
                  setDisplaySettings={setDisplaySettings}
                />
              </MoreItem>
              <MoreItem label={up("title")}>
                <UnitPreferencesMenu
                  unitPreferences={unitPreferences}
                  setUnitPreferences={setUnitPreferences}
                />
              </MoreItem>
              {!isCalibrating && (
                <MoreItem label={t("overlayOptions")}>
                  <DropdownCheckboxIconButton
                    description={t("overlayOptions")}
                    icon={<GridOnIcon ariaLabel={t("overlayOptions")} />}
                    disabledIcon={
                      <GridOffIcon ariaLabel={t("overlayOptions")} />
                    }
                    disableOptionKey="disabled"
                    options={displaySettings.overlay}
                    optionSettings={shownOverlayOptions}
                    setSelectedOptions={(options) => {
                      setDisplaySettings({
                        ...displaySettings,
                        overlay: {
                          ...displaySettings.overlay,
                          ...options,
                        },
                      });
                    }}
                  />
                </MoreItem>
              )}
              {!isCalibrating && (
                <MoreItem label={t("lineWeight")}>
                  <DropdownIconButton
                    loadStatus={lineThicknessStatus}
                    dropdownClassName="w-fit -left-5"
                    description={t("lineWeight")}
                    icon={<LineWeightIcon ariaLabel={t("lineWeight")} />}
                    options={lineThicknessOptions}
                    setSelection={setLineThickness}
                    selection={lineThickness}
                  />
                </MoreItem>
              )}
              {calibrationTools && (
                <MoreItem label={ct("menu")}>{calibrationTools}</MoreItem>
              )}
              {!isCalibrating && inMore("measure") && (
                <MoreItem label={t("measure")} closes>
                  {measureButton}
                </MoreItem>
              )}
              {!isCalibrating && inMore("measureTools") && (
                <MoreItem label={t("measureTools")} closes>
                  {measureToolsButton}
                </MoreItem>
              )}
              {inMore("connectRemote") && (
                <MoreItem
                  label={label("connectRemote", t("connectRemote"))}
                  closes
                >
                  <IconButton
                    onClick={remote.openModal}
                    active={remote.peers > 0}
                    ariaLabel={`${label("connectRemote", t("connectRemote"))}${remote.peers > 0 ? ` (${remote.peers})` : ""}`}
                  >
                    <RemoteIcon ariaLabel="" />
                  </IconButton>
                </MoreItem>
              )}
              {onOpenControls && (
                <MoreItem label={t("controlsShort")} closes>
                  <IconButton
                    onClick={onOpenControls}
                    ariaLabel={t("controls")}
                  >
                    <KeyboardIcon ariaLabel="" />
                  </IconButton>
                </MoreItem>
              )}
              {inMore("voice") && (
                <MoreItem label={label("voice", t("voice"))} closes>
                  <IconButton
                    onClick={onVoiceClick}
                    active={voiceListening}
                    ariaLabel={label("voice", t("voice"))}
                    aria-haspopup="dialog"
                  >
                    <MicIcon ariaLabel="" />
                  </IconButton>
                </MoreItem>
              )}
              {!isCalibrating && inMore("teaching") && (
                <MoreItem label={t("teaching")}>
                  <IconButton
                    onClick={onToggleTeaching}
                    active={teachingActive}
                    ariaLabel={t("teaching")}
                    ariaPressed={teachingActive}
                  >
                    <BrushIcon ariaLabel="" />
                  </IconButton>
                </MoreItem>
              )}
              {inMore("accessibility") && (
                <MoreItem label={a("settings")} closes>
                  <IconButton
                    onClick={() => setAccessibilityOpen(true)}
                    ariaLabel={a("settings")}
                    aria-haspopup="dialog"
                    aria-expanded={accessibilityOpen}
                  >
                    <AccessibilityIcon ariaLabel="" />
                  </IconButton>
                </MoreItem>
              )}
              <MoreItem label={t("help")}>
                <IconButton
                  onClick={onToggleHelp}
                  active={helpOpen}
                  ariaLabel={t("help")}
                  ariaPressed={helpOpen}
                >
                  <HelpIcon ariaLabel="" />
                </IconButton>
              </MoreItem>
              {isCalibrating && (
                <MoreItem label={t("info")}>
                  <IconButton href="/" ariaLabel={t("info")}>
                    <InfoIcon ariaLabel="" />
                  </IconButton>
                </MoreItem>
              )}
              {isCalibrating && inMore("mail") && (
                <MoreItem label={t("mail")} closes>
                  <IconButton
                    onClick={() => handleOpenMail()}
                    active={!mailRead.current}
                    ariaLabel={t("mail")}
                    aria-haspopup="dialog"
                  >
                    <MailIcon ariaLabel="" />
                  </IconButton>
                </MoreItem>
              )}
              {onShowAllTools && inMore("showAllTools") && (
                <MoreItem label={t("showAllTools")} closes>
                  <IconButton
                    onClick={onShowAllTools}
                    ariaLabel={t("showAllTools")}
                    aria-haspopup="dialog"
                  >
                    <TuneIcon ariaLabel="" />
                  </IconButton>
                </MoreItem>
              )}
            </HeaderMoreMenu>
            {isCalibrating ? (
              <div className="flex items-center gap-1">
                <InlineInput
                  className="relative flex flex-col"
                  inputClassName="pl-6 pr-7 w-24 xl:w-28"
                  handleChange={handleWidthChange}
                  id="width"
                  label={t("width")}
                  ariaLabel={`${a("gridWidth")} (${unitOfMeasure.toLocaleLowerCase()})`}
                  labelRight={unitOfMeasure.toLocaleLowerCase()}
                  name="width"
                  value={widthInput}
                  type="text"
                />
                <InlineInput
                  className="relative flex flex-col"
                  inputClassName="pl-6 pr-7 w-24 xl:w-28"
                  handleChange={handleHeightChange}
                  id="height"
                  label={t("height")}
                  ariaLabel={`${a("gridHeight")} (${unitOfMeasure.toLocaleLowerCase()})`}
                  labelRight={unitOfMeasure.toLocaleLowerCase()}
                  name="height"
                  value={heightInput}
                  type="text"
                />
                <InlineSelect
                  handleChange={(e) => setUnitOfMeasure(e.target.value)}
                  id="unit_of_measure"
                  name="unit_of_measure"
                  ariaLabel={a("unitOfMeasure")}
                  value={unitOfMeasure}
                  options={[
                    { value: IN, label: "in" },
                    { value: CM, label: "cm" },
                  ]}
                />
                {calibrationModeControl}
                <Tooltip description={t("delete")}>
                  <IconButton
                    onClick={handleResetCalibration}
                    ariaLabel={t("delete")}
                  >
                    <DeleteIcon ariaLabel="" />
                  </IconButton>
                </Tooltip>
                <Tooltip
                  description={
                    showingMovePad ? t("hideMovement") : t("showMovement")
                  }
                >
                  <IconButton
                    onClick={() => setShowingMovePad(!showingMovePad)}
                    ariaLabel={t("showMovement")}
                    ariaPressed={showingMovePad}
                  >
                    <MoveIcon ariaLabel="" />
                  </IconButton>
                </Tooltip>
              </div>
            ) : (
              <div
                className="flex items-center gap-1"
                role="toolbar"
                aria-label={t("tableActions")}
              >
                <Tooltip description={t("undo")}>
                  <IconButton
                    onClick={history.undo}
                    disabled={!history.canUndo}
                    ariaLabel={t("undo")}
                  >
                    <UndoIcon ariaLabel="" />
                  </IconButton>
                </Tooltip>
                <Tooltip description={t("redo")}>
                  <IconButton
                    onClick={history.redo}
                    disabled={!history.canRedo}
                    ariaLabel={t("redo")}
                  >
                    <RedoIcon ariaLabel="" />
                  </IconButton>
                </Tooltip>
                <Tooltip description={t("flipHorizontal")}>
                  <IconButton
                    onClick={handleFlipHorizontal}
                    disabled={zoomedOut || magnifying || locked}
                    ariaLabel={t("flipHorizontal")}
                  >
                    <FlipVerticalIcon ariaLabel="" />
                  </IconButton>
                </Tooltip>
                <Tooltip description={t("flipVertical")}>
                  <IconButton
                    onClick={handleFlipVertical}
                    disabled={zoomedOut || magnifying || locked}
                    ariaLabel={t("flipVertical")}
                  >
                    <FlipHorizontalIcon ariaLabel="" />
                  </IconButton>
                </Tooltip>
                <Tooltip description={t("rotate90")}>
                  <IconButton
                    onClick={handleRotate90}
                    disabled={zoomedOut || magnifying || locked}
                    ariaLabel={t("rotate90")}
                  >
                    <Rotate90DegreesCWIcon ariaLabel="" />
                  </IconButton>
                </Tooltip>
                <Tooltip description={t("recenter")}>
                  <IconButton
                    disabled={zoomedOut || magnifying || locked}
                    ariaLabel={t("recenter")}
                    onClick={actions.resetAndRecenter}
                  >
                    <RecenterIcon ariaLabel="" />
                  </IconButton>
                </Tooltip>
                <Tooltip description={t("magnify")}>{magnifyButton}</Tooltip>
                {inHeader("zoomOut") && (
                  <Tooltip description={t("zoomOut")}>{zoomOutButton}</Tooltip>
                )}
                <Tooltip description={t("invertColor")}>{invertButton}</Tooltip>
                {inHeader("measure") && (
                  <Tooltip description={t("measure")}>{measureButton}</Tooltip>
                )}
                {inHeader("measureTools") && (
                  <Tooltip description={t("measureTools")}>
                    {measureToolsButton}
                  </Tooltip>
                )}
                {setLocked && (
                  <Tooltip description={locked ? t("unlock") : t("lock")}>
                    <IconButton
                      onClick={() => setLocked(!locked)}
                      active={locked}
                      ariaLabel={locked ? t("unlock") : t("lock")}
                      ariaPressed={locked}
                    >
                      {locked ? (
                        <LockIcon ariaLabel="" />
                      ) : (
                        <LockOpenIcon ariaLabel="" />
                      )}
                    </IconButton>
                  </Tooltip>
                )}
              </div>
            )}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {statusBadge}
            <label
              className={`${visible(
                !isCalibrating,
              )} flex gap-2 items-center ${isDarkTheme(displaySettings) ? "bg-black" : "bg-white"} ${fileInputClassNames} ${getButtonStyleClasses(ButtonStyle.OUTLINE)} ${getColorClasses(buttonColor, ButtonStyle.OUTLINE)} !py-1.5 !px-3`}
            >
              <input
                ref={fileInputRef}
                disabled={
                  fileLoadStatus === LoadStatusEnum.LOADING && !isCalibrating
                }
                accept={acceptAttribute}
                className="hidden"
                id="pdfFile"
                onChange={handleFileChange}
                type="file"
              />
              {fileLoadStatus === LoadStatusEnum.LOADING && !isCalibrating ? (
                <LoadingSpinner className="mr-1 mt-0.5 w-4 h-4" />
              ) : (
                <PdfIcon ariaLabel={t("openPDF")} fill="currentColor" />
              )}
              <span className="hidden md:flex">{t("openPDF")}</span>
            </label>
            <Button
              onClick={handleCalibrateProjectButtonClick}
              className="flex align-middle whitespace-nowrap"
              style={ButtonStyle.FILLED}
              color={buttonColor}
            >
              {isCalibrating ? t("project") : t("calibrate")}
            </Button>
          </div>
        </nav>
      </header>
    </>
  );
}
