import { GuideStepId } from "@/_lib/guidance";

const W = 1.6;

const art: Record<GuideStepId, JSX.Element> = {
  // A garment outline with a size chart: choose a size.
  size: (
    <>
      <path d="M20 20 L40 12 Q55 22 70 12 L90 20 L82 38 L74 34 L74 78 L36 78 L36 34 L28 38 Z" />
      <line x1={36} y1={50} x2={74} y2={50} strokeDasharray="3 2" />
      <path d="M100 18 h50 v54 h-50 Z" />
      {[0, 1, 2, 3].map((i) => (
        <line key={i} x1={100} y1={30 + i * 14} x2={150} y2={30 + i * 14} />
      ))}
      <line x1={125} y1={18} x2={125} y2={72} />
      <rect x={100} y={44} width={50} height={14} fill="currentColor" fillOpacity={0.2} />
    </>
  ),
  // Iron pressing fabric.
  fabric: (
    <>
      <rect x={15} y={45} width={130} height={26} rx={2} />
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <line key={i} x1={15} y1={51 + i * 4} x2={145} y2={51 + i * 4} strokeOpacity={0.3} />
      ))}
      <path d="M50 40 L50 28 Q50 18 62 18 L110 18 Q124 18 128 34 L128 40 Z" />
      <path d="M62 18 Q70 10 84 12" />
    </>
  ),
  // Ruler measured against the projected grid.
  verify: (
    <>
      <rect x={15} y={15} width={130} height={50} strokeDasharray="4 3" />
      {[1, 2, 3].map((i) => (
        <line key={i} x1={15 + i * 32.5} y1={15} x2={15 + i * 32.5} y2={65} strokeOpacity={0.35} />
      ))}
      <rect x={15} y={68} width={130} height={9} />
      {Array.from({ length: 14 }, (_, i) => (
        <line key={i} x1={15 + i * 10} y1={68} x2={15 + i * 10} y2={i % 5 === 0 ? 75 : 72} />
      ))}
    </>
  ),
  // Grainline parallel to the selvage, a piece on the fold.
  layout: (
    <>
      <rect x={10} y={10} width={140} height={60} />
      <rect x={10} y={10} width={140} height={5} fill="currentColor" fillOpacity={0.35} />
      <path d="M40 24 L85 24 L85 62 L40 62 Z" />
      <line x1={50} y1={58} x2={50} y2={28} />
      <line x1={25} y1={20} x2={140} y2={20} strokeDasharray="2 3" />
      <path d="M110 24 L150 24 M110 62 L150 62 M150 24 L150 62" />
      <text x={128} y={46} fontSize={8} fill="currentColor" stroke="none" textAnchor="middle">
        ⟷
      </text>
    </>
  ),
  // Scissors / rotary cutter along a line.
  cut: (
    <>
      <path d="M15 60 Q60 20 145 40" strokeDasharray="5 3" />
      <circle cx={70} cy={40} r={14} />
      <circle cx={70} cy={40} r={3} />
      <line x1={70} y1={26} x2={70} y2={12} />
      <line x1={70} y1={54} x2={70} y2={68} />
    </>
  ),
  // A notch and a dot marked on a piece edge.
  mark: (
    <>
      <path d="M15 55 L60 55 L72 40 L84 55 L145 55" />
      <path d="M15 55 L15 75 L145 75 L145 55" strokeOpacity={0.5} />
      <circle cx={110} cy={35} r={4} fill="currentColor" />
      <path d="M96 20 L124 20 L124 50 L96 50 Z" strokeOpacity={0.4} strokeDasharray="3 3" />
    </>
  ),
  // A label on a stack of pieces.
  label: (
    <>
      <path d="M30 60 L120 60 L120 70 L30 70 Z" />
      <path d="M36 50 L126 50 L126 60" />
      <path d="M42 40 L132 40 L132 50" />
      <rect x={58} y={20} width={44} height={16} rx={2} fill="currentColor" fillOpacity={0.15} />
      <line x1={64} y1={28} x2={96} y2={28} />
    </>
  ),
};

export default function StepIllustration({
  step,
  label,
}: {
  step: GuideStepId;
  label: string;
}) {
  return (
    <svg
      role="img"
      aria-label={label}
      viewBox="0 0 160 80"
      className="w-full h-auto max-h-28 text-black dark:text-white"
      fill="none"
      stroke="currentColor"
      strokeWidth={W}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {art[step]}
    </svg>
  );
}
