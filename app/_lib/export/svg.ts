/** SVG writer (AFT-05): real units (mm), pieces as groups, one layer per kind. */
import { Pt } from "../pieces";
import { ExportModel, ExportPiece, MM_PER_PT } from "./scene";

export function esc(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

const n = (pt: number) => String(Math.round(pt * MM_PER_PT * 1000) / 1000);
const pt2 = (p: Pt) => `${n(p.x)} ${n(p.y)}`;

function ring(r: Pt[]): string {
  return r.length ? "M" + r.map(pt2).join("L") + "Z" : "";
}

function layer(id: string, label: string, body: string): string {
  return `<g id="layer-${id}" inkscape:groupmode="layer" inkscape:label="${esc(label)}">${body}</g>`;
}

function pieceGroup(p: ExportPiece, inner: string): string {
  if (!inner) return "";
  return `<g id="${esc(pieceId(p))}" data-piece="${esc(p.id)}">${inner}</g>`;
}

export function pieceId(p: ExportPiece, prefix = ""): string {
  return `${prefix}piece-${p.index}`;
}

export function buildSvg(model: ExportModel): string {
  const w = n(model.width);
  const h = n(model.height);
  const stroke = 'fill="none" stroke="#000" stroke-width="0.25"';

  const outline = model.pieces
    .map((p) =>
      pieceGroup(
        p,
        `<path d="${[p.outline, ...p.holes].map(ring).join("")}" fill-rule="evenodd" ${stroke}>` +
          `<title>${esc(p.name || "Piece")}</title></path>`,
      ),
    )
    .join("");

  const grain = model.pieces
    .map((p) => {
      if (!p.grain) return "";
      const [a, b] = p.grain.line;
      const arrows = p.grain.arrows
        .map((t) => `<path d="${ring(t)}" fill="#000" stroke="none"/>`)
        .join("");
      return pieceGroup(
        p,
        `<path d="M${pt2(a)}L${pt2(b)}" fill="none" stroke="#000" stroke-width="0.5"/>${arrows}`,
      );
    })
    .join("");

  const fold = model.pieces
    .map((p) =>
      p.foldLine
        ? pieceGroup(
            p,
            `<path d="M${pt2(p.foldLine[0])}L${pt2(p.foldLine[1])}" fill="none" stroke="#000" stroke-width="0.35" stroke-dasharray="8 2 1 2"/>`,
          )
        : "",
    )
    .join("");

  const labels = model.pieces
    .map((p) => {
      const size = Math.round(p.labelSize * MM_PER_PT * 100) / 100;
      const lh = size * 1.2;
      const y0 =
        p.labelPoint.y * MM_PER_PT - ((p.labelLines.length - 1) * lh) / 2;
      const x = n(p.labelPoint.x);
      const tspans = p.labelLines
        .map(
          (l, i) =>
            `<tspan x="${x}" y="${Math.round((y0 + i * lh) * 1000) / 1000}">${esc(l)}</tspan>`,
        )
        .join("");
      return pieceGroup(
        p,
        `<text font-family="Helvetica, Arial, sans-serif" font-size="${size}" text-anchor="middle" dominant-baseline="middle" fill="#000">${tspans}</text>`,
      );
    })
    .join("");

  const marks = model.pieces
    .map((p) =>
      pieceGroup(
        p,
        p.markings
          .map((m) => {
            if (m.kind === "line" && m.points.length > 1)
              return `<path d="M${m.points.map(pt2).join("L")}" ${stroke}/>`;
            if (m.kind === "text")
              return `<text x="${n(m.points[0].x)}" y="${n(m.points[0].y)}" font-size="3">${esc(m.text ?? "")}</text>`;
            return m.points
              .map(
                (q) =>
                  `<circle cx="${n(q.x)}" cy="${n(q.y)}" r="${m.kind === "notch" ? 0.8 : 1.5}" ${stroke}/>`,
              )
              .join("");
          })
          .join(""),
      ),
    )
    .join("");

  const credit = model.credits
    .map(
      (c, i) =>
        `<text x="${n(model.content.x)}" y="${n(model.height - 6 - (model.credits.length - 1 - i) * 9)}" font-size="2.5" font-family="Helvetica, Arial, sans-serif">${esc(c)}</text>`,
    )
    .join("");

  const meta =
    `<metadata>` +
    `<pattern-projector-export source="${esc(model.sourceName)}" patternScale="${model.patternScale}" units="mm">` +
    model.pieces
      .map(
        (p) =>
          `<piece id="${esc(pieceId(p))}" name="${esc(p.name)}" number="${esc(p.number)}" size="${esc(p.size)}" quantity="${p.quantity}" onFold="${p.onFold}" notes="${esc(p.notes)}"/>`,
      )
      .join("") +
    `</pattern-projector-export></metadata>`;

  return (
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<svg xmlns="http://www.w3.org/2000/svg" xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape" width="${w}mm" height="${h}mm" viewBox="0 0 ${w} ${h}">` +
    `<title>${esc(model.sourceName)}</title>${meta}` +
    layer("outline", "Outline", outline) +
    layer("grainline", "Grainline", grain + fold) +
    layer("labels", "Labels", labels) +
    layer("markings", "Markings", marks) +
    layer("credits", "Credits", credit) +
    `</svg>\n`
  );
}
