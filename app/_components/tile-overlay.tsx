import { CSSProperties } from "react";
import { useTranslations } from "next-intl";
import { TileLayout, TilePlacement } from "@/_lib/tile-layout";
import { SeamReport } from "@/_lib/tile-detect";
import { formatPoints } from "@/_lib/tile-units";

/**
 * CSS that puts a page where tile-layout.ts says it goes: the same math the
 * PDF export uses.
 */
export function tileStyle(
  tile: TilePlacement,
  cssScale: number,
): CSSProperties {
  const { offset } = tile;
  const moved = offset.x !== 0 || offset.y !== 0 || offset.rotation !== 0;
  return {
    position: "absolute",
    left: `${tile.x * cssScale}px`,
    top: `${tile.y * cssScale}px`,
    width: `${tile.width * cssScale}px`,
    height: `${tile.height * cssScale}px`,
    transformOrigin: "50% 50%",
    transform: moved
      ? `translate(${offset.x * cssScale}px, ${offset.y * cssScale}px) rotate(${offset.rotation}deg)`
      : undefined,
  };
}

/**
 * Seam check overlay: outlines the visible part of every page, marks the page
 * picked for adjustment, and labels joins where lines don't continue.
 * It sits inside the themed viewer, so its black lines follow the theme.
 */
export default function TileOverlay({
  layout,
  cssScale,
  showSeams,
  selectedPage,
  seamReports,
}: {
  layout: TileLayout;
  cssScale: number;
  showSeams: boolean;
  selectedPage: number | null;
  seamReports: SeamReport[];
}) {
  const t = useTranslations("TileAssembly");
  if (!showSeams && selectedPage === null) return null;
  return (
    <div
      className="pointer-events-none"
      style={{ position: "absolute", inset: 0 }}
      data-testid="tile-overlay"
    >
      {layout.tiles.map((tile) => {
        if (tile.page <= 0) return null;
        const selected = tile.page === selectedPage;
        if (!showSeams && !selected) return null;
        const v = tile.visible;
        return (
          <div key={`seam-${tile.index}`} style={tileStyle(tile, cssScale)}>
            <div
              style={{
                position: "absolute",
                left: `${v.x * cssScale}px`,
                top: `${v.y * cssScale}px`,
                width: `${v.width * cssScale}px`,
                height: `${v.height * cssScale}px`,
                outline: selected ? "4px solid #000" : "1px dashed #000",
                outlineOffset: selected ? "-2px" : "-0.5px",
              }}
            >
              {(showSeams || selected) && (
                <span className="absolute left-1 top-1 bg-white text-black text-xs px-1 border border-black">
                  {t("pageLabel", { page: tile.page })}
                </span>
              )}
            </div>
          </div>
        );
      })}
      {showSeams &&
        seamReports
          .filter((r) => r.status === "misaligned")
          .map((r) => {
            const vertical = r.side === "right";
            const length = vertical ? r.to.y - r.from.y : r.to.x - r.from.x;
            return (
              <div key={`report-${r.a}-${r.b}`}>
                <div
                  style={{
                    position: "absolute",
                    left: `${r.from.x * cssScale - (vertical ? 2 : 0)}px`,
                    top: `${r.from.y * cssScale - (vertical ? 0 : 2)}px`,
                    width: vertical ? "4px" : `${length * cssScale}px`,
                    height: vertical ? `${length * cssScale}px` : "4px",
                    background:
                      "repeating-linear-gradient(45deg, #000 0 6px, transparent 6px 12px)",
                  }}
                />
                <span
                  className="absolute bg-white text-black text-sm font-bold px-1 border-2 border-black whitespace-nowrap"
                  style={{
                    left: `${r.mid.x * cssScale}px`,
                    top: `${r.mid.y * cssScale}px`,
                    transform: "translate(-50%, -50%)",
                  }}
                >
                  {t("seamStep", { size: formatPoints(r.median) })}
                </span>
              </div>
            );
          })}
    </div>
  );
}
