import {
  MenuStates,
  SideMenuType,
  toggleSideMenuStates,
} from "@/_lib/menu-states";
import Tooltip from "@/_components/tooltip/tooltip";
import { IconButton } from "@/_components/buttons/icon-button";
import { useTranslations } from "next-intl";
import StitchMenu from "@/_components/menus/stitch-menu";
import ScaleMenu from "@/_components/menus/scale-menu";
import LayerMenu from "@/_components/menus/layer-menu";
import { Dispatch, SetStateAction } from "react";
import LayersIcon from "@/_icons/layers-icon";
import FlexWrapIcon from "@/_icons/flex-wrap-icon";
import { Layers } from "@/_lib/layers";
import { StitchSettingsAction } from "@/_reducers/stitchSettingsReducer";
import { StitchSettings } from "@/_lib/interfaces/stitch-settings";
import { LayerAction } from "@/_reducers/layersReducer";
import { PatternScaleAction } from "@/_reducers/patternScaleReducer";
import TuneIcon from "@/_icons/tune-icon";
import FabricIcon from "@/_icons/fabric-icon";
import StraightenIcon from "@/_icons/straighten-icon";
import FabricMenu from "@/_components/fabric/fabric-menu";
import GuidesMenu from "@/_components/fabric/guides-menu";
import SizeIsolationIcon from "@/_icons/size-isolation-icon";
import { ReactNode } from "react";
import PiecesIcon from "@/_icons/pieces-icon";
import PiecesPanel from "@/_components/pieces/pieces-panel";
import FabricLayoutIcon from "@/_icons/fabric-layout-icon";
import LayoutPanel from "@/_components/layout/layout-panel";
import ProjectPanel from "@/_components/projects/project-panel";
import FolderIcon from "@/_icons/folder-icon";
import ExportPanel from "@/_components/menus/export-panel";
import DownloadIcon from "@/_icons/download-icon";
import ModesIcon from "@/_icons/modes-icon";
import ModesPanel from "@/_components/niche/modes-panel";
import {
  ToolSettings,
  getDefaultToolSettings,
  isRailItemVisible,
} from "@/_lib/simple-mode";

export default function SideMenu({
  menuStates,
  setMenuStates,
  pageCount,
  layers,
  dispatchLayersAction,
  file,
  stitchSettings,
  dispatchStitchSettings,
  patternScale,
  dispatchPatternScaleAction,
  svgDpi,
  setSvgDpi,
  scaleCheckPanel,
  sizeMenu,
  toolSettings = getDefaultToolSettings(),
}: {
  menuStates: MenuStates;
  setMenuStates: Dispatch<SetStateAction<MenuStates>>;
  pageCount: number;
  layers: Layers;
  dispatchLayersAction: Dispatch<LayerAction>;
  file: File | null;
  dispatchStitchSettings: Dispatch<StitchSettingsAction>;
  stitchSettings: StitchSettings;
  patternScale: string;
  dispatchPatternScaleAction: Dispatch<PatternScaleAction>;
  svgDpi: number | null;
  setSvgDpi: (dpi: number) => void;
  /** Scale check (IMP-05), shown in the scale menu. */
  scaleCheckPanel?: ReactNode;
  /** "My size" and line styles panel (SIZE-01, IMP-03). */
  sizeMenu?: ReactNode;
  /** Simple mode shows only stitch, layers, my size and scale. */
  toolSettings?: ToolSettings;
}) {
  const sz = useTranslations("SizeMenu");
  const sc = useTranslations("ScaleMenu");
  const h = useTranslations("Header");
  const l = useTranslations("LayerMenu");
  const f = useTranslations("FabricMenu");
  const gm = useTranslations("GuidesMenu");
  const pc = useTranslations("Pieces");
  const lt = useTranslations("Layout");
  const pj = useTranslations("Projects");
  const ex = useTranslations("Export");
  const nm = useTranslations("Niche");

  const numberOfLayers = Object.entries(layers).length;
  const disableStitchMenu =
    pageCount === 0 || file?.name.toLocaleUpperCase().endsWith(".SVG");

  const layersLabel =
    numberOfLayers > 0
      ? menuStates.layers
        ? l("layersOff")
        : l("layersOn")
      : l("noLayers");
  const stitchLabel = menuStates.stitch
    ? h("stitchMenuHide")
    : disableStitchMenu
      ? h("stitchMenuDisabled")
      : h("stitchMenuShow");

  // Rail buttons, top to bottom. DOM order matches what is seen so the tab
  // order does too.
  const allRail: {
    menu: SideMenuType;
    label: string;
    icon: ReactNode;
    disabled?: boolean;
  }[] = [
    {
      menu: SideMenuType.stitch,
      label: stitchLabel,
      icon: <FlexWrapIcon ariaLabel="" />,
      disabled: disableStitchMenu,
    },
    {
      menu: SideMenuType.layers,
      label: layersLabel,
      icon: <LayersIcon ariaLabel="" />,
      disabled: numberOfLayers === 0,
    },
    {
      menu: SideMenuType.sizes,
      label: menuStates.sizes ? sz("hideMenu") : sz("showMenu"),
      icon: <SizeIsolationIcon ariaLabel="" />,
    },
    {
      menu: SideMenuType.layout,
      label: menuStates.layout ? lt("hide") : lt("show"),
      icon: <FabricLayoutIcon ariaLabel="" />,
    },
    {
      menu: SideMenuType.pieces,
      label: menuStates.pieces ? pc("hide") : pc("show"),
      icon: <PiecesIcon ariaLabel="" />,
    },
    {
      menu: SideMenuType.project,
      label: menuStates.project ? pj("hide") : pj("show"),
      icon: <FolderIcon ariaLabel="" />,
    },
    {
      menu: SideMenuType.export,
      label: menuStates.export ? ex("hide") : ex("show"),
      icon: <DownloadIcon ariaLabel="" />,
    },
    {
      menu: SideMenuType.modes,
      label: menuStates.modes ? nm("hide") : nm("show"),
      icon: <ModesIcon ariaLabel="" />,
    },
    {
      menu: SideMenuType.scale,
      label: menuStates.scale ? sc("hide") : sc("show"),
      icon: <TuneIcon ariaLabel="" />,
    },
    {
      menu: SideMenuType.fabric,
      label: menuStates.fabric ? f("hide") : f("show"),
      icon: <FabricIcon ariaLabel="" />,
    },
    {
      menu: SideMenuType.guides,
      label: menuStates.guides ? gm("hide") : gm("show"),
      icon: <StraightenIcon ariaLabel="" />,
    },
  ];
  const shown = (menu: SideMenuType) => isRailItemVisible(menu, toolSettings);
  const rail = allRail.filter((item) => shown(item.menu));
  // A panel left open from "all tools" closes with simple mode.
  const open = (menu: SideMenuType) => menuStates[menu] && shown(menu);

  return (
    <div className="pointer-events-auto flex w-fit">
      <div className="side-menu-rail w-16 flex flex-col justify-start gap-2 p-2 bg-opacity-60 dark:bg-opacity-50 bg-white dark:bg-black left-0 border-b border-r dark:border-gray-700 transition-all duration-500">
        {rail.map((item) => (
          <Tooltip
            key={item.menu}
            // to make button underneath clickable
            className="pointer-events-none"
            description={item.label}
            right
          >
            <IconButton
              className="pointer-events-auto"
              active={menuStates[item.menu]}
              disabled={item.disabled}
              focusableWhenDisabled
              ariaLabel={item.label}
              aria-expanded={menuStates[item.menu]}
              onClick={() =>
                setMenuStates(toggleSideMenuStates(menuStates, item.menu))
              }
            >
              {item.icon}
            </IconButton>
          </Tooltip>
        ))}
      </div>

      {open(SideMenuType.stitch) && (
        <StitchMenu
          dispatchStitchSettings={dispatchStitchSettings}
          stitchSettings={stitchSettings}
          pageCount={pageCount}
          file={file}
          layers={layers}
        />
      )}
      {open(SideMenuType.scale) && (
        <ScaleMenu
          patternScale={patternScale}
          dispatchPatternScaleAction={dispatchPatternScaleAction}
          svgDpi={svgDpi}
          setSvgDpi={setSvgDpi}
        >
          {scaleCheckPanel}
        </ScaleMenu>
      )}
      {open(SideMenuType.fabric) && <FabricMenu />}
      {open(SideMenuType.guides) && <GuidesMenu />}
      {open(SideMenuType.sizes) && sizeMenu}
      {open(SideMenuType.pieces) && <PiecesPanel />}
      {open(SideMenuType.layout) && <LayoutPanel />}
      {open(SideMenuType.project) && <ProjectPanel />}
      {open(SideMenuType.modes) && <ModesPanel />}
      {open(SideMenuType.export) && (
        <ExportPanel
          file={file}
          stitchSettings={stitchSettings}
          layers={layers}
        />
      )}
      {open(SideMenuType.layers) && (
        <LayerMenu dispatchLayerAction={dispatchLayersAction} layers={layers} />
      )}
    </div>
  );
}
