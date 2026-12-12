import { Layers } from "./layers";

export interface MenuStates {
  nav: boolean;
  layers: boolean;
  stitch: boolean;
  scale: boolean;
  fabric: boolean;
  guides: boolean;
  sizes: boolean;
  pieces: boolean;
  layout: boolean;
  project: boolean;
  export: boolean;
  modes: boolean;
}

export enum SideMenuType {
  layers = "layers",
  stitch = "stitch",
  scale = "scale",
  fabric = "fabric",
  guides = "guides",
  sizes = "sizes",
  pieces = "pieces",
  layout = "layout",
  project = "project",
  export = "export",
  modes = "modes",
}

export function toggleSideMenuStates(
  menuStates: MenuStates,
  menu: SideMenuType,
) {
  const visible = !menuStates[menu];
  const newMenuStates = getDefaultMenuStates();
  newMenuStates[menu] = visible;
  return newMenuStates;
}

export function getDefaultMenuStates(): MenuStates {
  return {
    nav: true,
    layers: false,
    stitch: false,
    scale: false,
    fabric: false,
    guides: false,
    sizes: false,
    pieces: false,
    layout: false,
    project: false,
    export: false,
    modes: false,
  };
}

export function getMenuStatesFromPageCount(
  menuStates: MenuStates,
  pageCount: number,
) {
  if (pageCount > 1) {
    return {
      ...getDefaultMenuStates(),
      stitch: true,
    };
  } else {
    return menuStates;
  }
}

export function getMenuStatesFromLayers(
  menuStates: MenuStates,
  layers: Layers,
) {
  if (menuStates.stitch) {
    return menuStates;
  } else {
    return {
      ...getDefaultMenuStates(),
      layers: Object.keys(layers).length > 0,
    };
  }
}

export function sideMenuOpen(menuStates: MenuStates) {
  for (const m in SideMenuType) {
    if (menuStates[m as SideMenuType]) {
      return true;
    }
  }
  return false;
}
