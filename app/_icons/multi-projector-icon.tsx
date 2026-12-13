export default function MultiProjectorIcon({
  ariaLabel,
}: {
  ariaLabel: string;
}) {
  return (
    <svg
      aria-label={ariaLabel}
      xmlns="http://www.w3.org/2000/svg"
      height="24"
      viewBox="0 0 24 24"
      width="24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
    >
      <rect x="2" y="6" width="12" height="12" rx="1" />
      <rect x="10" y="6" width="12" height="12" rx="1" strokeDasharray="3 2" />
    </svg>
  );
}
