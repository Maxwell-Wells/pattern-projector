"use client";

import { useOptionalProject } from "@/_hooks/use-project";
import { usePieces } from "@/_hooks/use-pieces";
import { blockCornersLayout } from "@/_lib/projects/recut";

/** AFT-04: the block-fused rectangle at true size, fixed on the table. */
export default function RecutBlock({ stroke }: { stroke: string }) {
  const project = useOptionalProject();
  const { global } = usePieces();
  const block = project?.recut.block;
  if (!block) return null;
  const pts = blockCornersLayout(block, global)
    .map((p) => `${p.x},${p.y}`)
    .join(" ");
  return (
    <polygon
      points={pts}
      fill="none"
      stroke={stroke}
      strokeWidth={3}
      strokeDasharray="18 8"
      data-recut-block
    />
  );
}
