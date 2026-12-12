import {
  CadParseResult,
  CadShape,
  CadWarning,
  PathSegment,
  Vec,
} from "./types";

/** HP plotter units per millimetre (0.025 mm each). */
export const HPGL_UNITS_PER_MM = 40;

export interface HpglOptions {
  /** Plotter units per millimetre. Defaults to 40. */
  unitsPerMm?: number;
}

export function isHpgl(text: string): boolean {
  return /(^|[;\s\x1b])(IN|PU|PD|PA|SP)\b/i.test(text.slice(0, 2000));
}

/** Splits HPGL into [mnemonic, parameter text] pairs. */
function commands(text: string): [string, string][] {
  const cleaned = text
    .replace(/\x1b\.[^;:]*[;:]/g, "") // PCL / HP-GL/2 device control
    .replace(/\x1b%[-0-9A-Z]*/g, "")
    .replace(/\r|\n/g, ";");
  const out: [string, string][] = [];
  for (const raw of cleaned.split(";")) {
    // One statement can hold several commands, e.g. "PU0,0PD10,10".
    const re = /([A-Za-z]{2})([^A-Za-z]*)/g;
    let m: RegExpExecArray | null;
    const stmt = raw.trim();
    if (stmt.toUpperCase().startsWith("LB")) {
      out.push(["LB", stmt.slice(2)]);
      continue;
    }
    while ((m = re.exec(stmt))) out.push([m[1].toUpperCase(), m[2].trim()]);
  }
  return out;
}

function numbers(params: string): number[] {
  return params
    .split(/[\s,]+/)
    .filter((s) => s !== "")
    .map(Number)
    .filter((n) => Number.isFinite(n));
}

export function parseHpgl(
  text: string,
  options: HpglOptions = {},
): CadParseResult {
  const unitsPerMm =
    options.unitsPerMm && options.unitsPerMm > 0
      ? options.unitsPerMm
      : HPGL_UNITS_PER_MM;
  const warnings: CadWarning[] = [];
  const warned = new Set<string>();
  const warn = (key: string, values?: Record<string, string | number>) => {
    const id = key + JSON.stringify(values ?? {});
    if (!warned.has(id)) {
      warned.add(id);
      warnings.push({ key, values });
    }
  };

  const shapes: CadShape[] = [];
  let pen = 1;
  let down = false;
  let relative = false;
  let pos: Vec = { x: 0, y: 0 };
  let current: { start: Vec; segments: PathSegment[]; pen: number } | null =
    null;

  const flush = () => {
    if (current && current.segments.length > 0) {
      shapes.push({
        kind: "path",
        layer: `Pen ${current.pen}`,
        start: current.start,
        segments: current.segments,
        closed: false,
      });
    }
    current = null;
  };

  const moveTo = (p: Vec) => {
    if (down) {
      if (!current) current = { start: pos, segments: [], pen };
      if (p.x !== pos.x || p.y !== pos.y) {
        current.segments.push({ type: "line", to: p });
      }
    } else {
      flush();
    }
    pos = p;
  };

  const plot = (params: number[]) => {
    for (let i = 0; i + 1 < params.length; i += 2) {
      moveTo(
        relative
          ? { x: pos.x + params[i], y: pos.y + params[i + 1] }
          : { x: params[i], y: params[i + 1] },
      );
    }
  };

  for (const [cmd, params] of commands(text)) {
    switch (cmd) {
      case "IN":
        flush();
        pen = 1;
        down = false;
        relative = false;
        break;
      case "SP":
        flush();
        pen = Math.max(0, Math.round(numbers(params)[0] ?? 0));
        break;
      case "PU":
        flush();
        down = false;
        plot(numbers(params));
        break;
      case "PD": {
        flush();
        down = true;
        const p = numbers(params);
        if (p.length === 0) {
          // A bare PD is a dot.
          shapes.push({ kind: "point", layer: `Pen ${pen}`, at: pos });
        } else {
          plot(p);
        }
        break;
      }
      case "PA":
        relative = false;
        plot(numbers(params));
        break;
      case "PR":
        relative = true;
        plot(numbers(params));
        break;
      case "CI": {
        const r = numbers(params)[0];
        if (r > 0)
          shapes.push({ kind: "circle", layer: `Pen ${pen}`, center: pos, r });
        break;
      }
      case "DF":
      case "PS":
      case "IP":
      case "IW":
      case "LT":
      case "VS":
      case "FS":
      case "SI":
      case "SL":
      case "DI":
      case "RO":
      case "PG":
      case "NR":
      case "PW":
      case "CT":
      case "AF":
      case "AH":
      case "CP":
        break;
      case "SC":
        warn("hpglScaleIgnored");
        break;
      case "LB":
        warn("hpglLabelSkipped");
        break;
      default:
        warn("hpglCommandSkipped", { command: cmd });
    }
  }
  flush();

  return {
    format: "hpgl",
    shapes,
    pieces: [],
    units: {
      mmPerUnit: 1 / unitsPerMm,
      source: options.unitsPerMm ? "hpgl-user" : "hpgl-default",
    },
    suggestedMmPerUnit: null,
    annotations: {},
    hiddenLayers: [],
    warnings,
  };
}
