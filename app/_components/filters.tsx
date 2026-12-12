import { createElement, ReactNode, useMemo } from "react";
import {
  STYLE_FILTER_ID,
  STYLE_FILTER_PLAIN_ID,
} from "@/_lib/display-settings";
import {
  buildStyleFilter,
  DisplayStyle,
  FilterPrimitive,
} from "@/_lib/display-style";

function renderPrimitives(primitives: FilterPrimitive[]): ReactNode[] {
  return primitives.map((p, i) =>
    createElement(
      p.tag,
      { key: i, ...p.attrs },
      p.children ? renderPrimitives(p.children) : undefined,
    ),
  );
}

export default function Filters({
  style,
  morphology = true,
}: {
  style?: DisplayStyle;
  morphology?: boolean;
}) {
  const custom = useMemo(
    () => (style ? buildStyleFilter(style, { morphology }) : null),
    [style, morphology],
  );
  const plain = useMemo(
    () =>
      style
        ? buildStyleFilter(
            { ...style, lineWidth: 0, extendLines: false },
            { morphology },
          )
        : null,
    [style, morphology],
  );
  // The custom style filter covers exactly the pattern (no default 10% margin)
  // so the background wash stops at the pattern's edge.
  const region = {
    x: "0%",
    y: "0%",
    width: "100%",
    height: "100%",
    colorInterpolationFilters: "sRGB" as const,
  };
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width="0"
      height="0"
      style={{ position: "absolute" }}
      aria-hidden="true"
    >
      <filter id="erode-1">
        <feMorphology operator="erode" radius="1" />
      </filter>
      <filter id="erode-2">
        <feMorphology operator="erode" radius="2" />
      </filter>
      <filter id="erode-3">
        <feMorphology operator="erode" radius="3" />
      </filter>
      {custom && (
        <filter id={STYLE_FILTER_ID} {...region}>
          {renderPrimitives(custom)}
        </filter>
      )}
      {plain && (
        <filter id={STYLE_FILTER_PLAIN_ID} {...region}>
          {renderPrimitives(plain)}
        </filter>
      )}
    </svg>
  );
}
