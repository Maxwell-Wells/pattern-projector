export default function BiasIcon({ ariaLabel }: { ariaLabel: string }) {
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
      <path d="M2 20h20" />
      <path d="M4 16 14 6M8 18 18 8M12 20 21 11" strokeDasharray="3 2" />
    </svg>
  );
}
