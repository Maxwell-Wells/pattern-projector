export default function RotateToAngleIcon({
  ariaLabel,
}: {
  ariaLabel: string;
}) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      height="24px"
      viewBox="0 0 24 24"
      width="24px"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      aria-label={ariaLabel}
    >
      <path d="M3 19h18M3 19 16 6" />
      <path d="M11 19a8 8 0 0 0-2.3-5.7" />
    </svg>
  );
}
