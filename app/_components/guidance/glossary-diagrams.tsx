import { ReactNode } from "react";
import { useTranslations } from "next-intl";
import { GlossaryTermId } from "@/_lib/glossary";

type Label = (key: string) => string;

const FABRIC = "currentColor";

/** Fabric rectangle with horizontal weave lines (the grain). */
function Weave({
  x,
  y,
  w,
  h,
  step = 6,
}: {
  x: number;
  y: number;
  w: number;
  h: number;
  step?: number;
}) {
  const lines = [];
  for (let yy = y + step; yy < y + h; yy += step) {
    lines.push(
      <line
        key={yy}
        x1={x}
        x2={x + w}
        y1={yy}
        y2={yy}
        strokeOpacity={0.25}
        strokeWidth={1}
      />,
    );
  }
  return (
    <g>
      <rect x={x} y={y} width={w} height={h} fill="none" strokeWidth={1.5} />
      {lines}
    </g>
  );
}

function Text({
  x,
  y,
  children,
  anchor = "middle",
}: {
  x: number;
  y: number;
  children: ReactNode;
  anchor?: "start" | "middle" | "end";
}) {
  return (
    <text
      x={x}
      y={y}
      textAnchor={anchor}
      fontSize={9}
      fill="currentColor"
      stroke="none"
    >
      {children}
    </text>
  );
}

function Arrow({
  x1,
  y1,
  x2,
  y2,
}: {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}) {
  const a = Math.atan2(y2 - y1, x2 - x1);
  const s = 5;
  const p = (da: number) =>
    `${x2 - s * Math.cos(a + da)},${y2 - s * Math.sin(a + da)}`;
  return (
    <g strokeWidth={1.5}>
      <line x1={x1} y1={y1} x2={x2} y2={y2} />
      <polyline points={`${p(0.45)} ${x2},${y2} ${p(-0.45)}`} fill="none" />
    </g>
  );
}

const diagrams: Partial<Record<GlossaryTermId, (l: Label) => ReactNode>> = {
  grain: (l) => (
    <>
      <Weave x={30} y={12} w={100} h={70} />
      <Arrow x1={40} y1={90} x2={120} y2={90} />
      <Text x={80} y={80}>{l("grain")}</Text>
    </>
  ),
  grainline: (l) => (
    <>
      <path
        d="M40 15 L120 15 L130 85 L30 85 Z"
        fill="none"
        strokeWidth={1.5}
      />
      <Arrow x1={35} y1={50} x2={125} y2={50} />
      <line x1={35} y1={44} x2={35} y2={56} strokeWidth={1.5} />
      <Text x={80} y={43}>{l("grain")}</Text>
    </>
  ),
  crossGrain: (l) => (
    <>
      <Weave x={30} y={12} w={100} h={70} />
      <Arrow x1={145} y1={20} x2={145} y2={75} />
      <Text x={125} y={95}>{l("crossGrain")}</Text>
      <Arrow x1={20} y1={90} x2={70} y2={90} />
      <Text x={20} y={80} anchor="start">{l("grain")}</Text>
    </>
  ),
  bias: (l) => (
    <>
      <Weave x={30} y={12} w={100} h={70} />
      <Arrow x1={50} y1={75} x2={110} y2={20} />
      <Text x={125} y={95}>{l("bias")}</Text>
    </>
  ),
  selvage: (l) => (
    <>
      <Weave x={20} y={12} w={120} h={76} />
      <rect x={20} y={12} width={120} height={7} fill="currentColor" fillOpacity={0.35} />
      <rect x={20} y={81} width={120} height={7} fill="currentColor" fillOpacity={0.35} />
      <Text x={80} y={9}>{l("selvage")}</Text>
      <Text x={80} y={98}>{l("selvage")}</Text>
    </>
  ),
  nap: (l) => (
    <>
      <Weave x={30} y={12} w={100} h={70} step={10} />
      {[0, 1, 2].map((r) =>
        [0, 1, 2, 3].map((c) => (
          <polyline
            key={`${r}-${c}`}
            points={`${45 + c * 24},${28 + r * 20} ${53 + c * 24},${22 + r * 20} ${61 + c * 24},${28 + r * 20}`}
            fill="none"
            strokeWidth={1.5}
          />
        )),
      )}
      <Arrow x1={60} y1={92} x2={110} y2={92} />
    </>
  ),
  fold: (l) => (
    <>
      <path d="M30 70 L60 40 L130 40 L100 70 Z" fill="none" strokeWidth={1.5} />
      <path d="M30 70 L30 82 L100 82 L100 70" fill="none" strokeWidth={1.5} />
      <Text x={20} y={58} anchor="end">{l("fold")}</Text>
      <line x1={24} y1={60} x2={40} y2={66} strokeWidth={1} />
    </>
  ),
  onTheFold: (l) => (
    <>
      <line x1={80} y1={8} x2={80} y2={92} strokeWidth={1.5} strokeDasharray="4 3" />
      <path
        d="M80 15 L120 15 Q132 50 120 85 L80 85"
        fill="none"
        strokeWidth={1.5}
      />
      <path
        d="M80 15 L40 15 Q28 50 40 85 L80 85"
        fill="none"
        strokeWidth={1}
        strokeOpacity={0.4}
        strokeDasharray="3 3"
      />
      <Text x={80} y={99}>{l("fold")}</Text>
    </>
  ),
  notch: (l) => (
    <>
      <path d="M20 40 L65 40 L80 52 L95 40 L140 40" fill="none" strokeWidth={1.5} />
      <path d="M20 40 L20 85 L140 85 L140 40" fill="none" strokeWidth={1.5} />
      <Text x={80} y={32}>{l("cutLine")}</Text>
    </>
  ),
  dot: (l) => (
    <>
      <path d="M30 15 L130 15 L130 85 L30 85 Z" fill="none" strokeWidth={1.5} />
      <circle cx={80} cy={50} r={4} fill="currentColor" />
      <circle cx={50} cy={30} r={4} fill="currentColor" />
      <circle cx={110} cy={70} r={4} fill="currentColor" />
    </>
  ),
  ease: (l) => (
    <>
      <ellipse cx={60} cy={50} rx={22} ry={34} fill="none" strokeWidth={1.5} />
      <ellipse cx={100} cy={50} rx={34} ry={44} fill="none" strokeWidth={1.5} strokeDasharray="4 3" />
      <Text x={60} y={53}>{l("body")}</Text>
      <Text x={100} y={53}>{l("garment")}</Text>
    </>
  ),
  seamAllowance: (l) => (
    <>
      <rect x={25} y={15} width={110} height={70} fill="none" strokeWidth={1.5} />
      <rect x={40} y={30} width={80} height={40} fill="none" strokeWidth={1.5} strokeDasharray="4 3" />
      <Text x={80} y={53}>{l("seamLine")}</Text>
      <Text x={80} y={11}>{l("cutLine")}</Text>
      <Text x={80} y={96}>{l("allowance")}</Text>
    </>
  ),
  dart: (l) => (
    <>
      <path d="M25 15 L135 15 L135 85 L25 85 Z" fill="none" strokeWidth={1.5} />
      <path d="M25 40 L90 50 L25 60 Z" fill="currentColor" fillOpacity={0.2} strokeWidth={1.5} />
    </>
  ),
  rightSide: (l) => (
    <>
      <rect x={15} y={20} width={55} height={60} fill="currentColor" fillOpacity={0.15} strokeWidth={1.5} />
      <rect x={90} y={20} width={55} height={60} fill="none" strokeWidth={1.5} />
      {[0, 1, 2, 3].map((i) => (
        <line key={i} x1={90} y1={32 + i * 14} x2={145} y2={32 + i * 14} strokeOpacity={0.4} />
      ))}
      <Text x={42} y={94}>{l("rightSide")}</Text>
      <Text x={118} y={94}>{l("wrongSide")}</Text>
    </>
  ),
  cutPair: (l) => (
    <>
      <path d="M30 20 Q60 50 30 80 L60 80 Q75 50 60 20 Z" fill="none" strokeWidth={1.5} />
      <path d="M130 20 Q100 50 130 80 L100 80 Q85 50 100 20 Z" fill="none" strokeWidth={1.5} />
      <Text x={45} y={95}>{l("left")}</Text>
      <Text x={115} y={95}>{l("right")}</Text>
    </>
  ),
  trueScale: (l) => (
    <>
      <rect x={20} y={25} width={120} height={40} fill="none" strokeWidth={1.5} />
      {Array.from({ length: 13 }, (_, i) => (
        <line key={i} x1={20 + i * 10} y1={65} x2={20 + i * 10} y2={i % 5 === 0 ? 78 : 72} />
      ))}
      <line x1={20} y1={65} x2={140} y2={65} />
    </>
  ),
};

export function hasDiagram(id: GlossaryTermId) {
  return id in diagrams;
}

export default function GlossaryDiagram({
  id,
  label,
  className,
}: {
  id: GlossaryTermId;
  label: string;
  className?: string;
}) {
  const t = useTranslations("Glossary.diagramLabels");
  const draw = diagrams[id];
  if (!draw) return null;
  return (
    <svg
      role="img"
      aria-label={label}
      viewBox="0 0 160 100"
      className={className ?? "w-full max-w-[200px] h-auto text-black dark:text-white"}
      fill="none"
      stroke={FABRIC}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {draw((k) => t(k as any))}
    </svg>
  );
}
