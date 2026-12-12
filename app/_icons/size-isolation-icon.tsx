/** Nested size lines with one emphasised. */
export default function SizeIsolationIcon({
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
      aria-label={ariaLabel}
    >
      <path
        d="M4 20 V8 a4 4 0 0 1 4 -4 H20"
        strokeWidth="1"
        strokeDasharray="2 2"
      />
      <path d="M8 20 V11 a3 3 0 0 1 3 -3 H20" strokeWidth="3" />
      <path
        d="M12 20 V14 a2 2 0 0 1 2 -2 H20"
        strokeWidth="1"
        strokeDasharray="4 2"
      />
    </svg>
  );
}
