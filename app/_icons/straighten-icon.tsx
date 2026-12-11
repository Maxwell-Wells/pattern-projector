export default function StraightenIcon({ ariaLabel }: { ariaLabel: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      height="24px"
      viewBox="0 0 24 24"
      width="24px"
      fill="currentColor"
      aria-label={ariaLabel}
    >
      <path d="M3 7h18a1 1 0 0 1 1 1v8a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1Zm1 2v6h16V9h-2v3h-2V9h-2v3h-2V9h-2v3H8V9H6v3H4V9Z" />
    </svg>
  );
}
