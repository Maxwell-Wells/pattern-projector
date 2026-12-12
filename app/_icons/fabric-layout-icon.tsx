/** Fabric bolt with pieces laid out: fabric layout planner. */
export default function FabricLayoutIcon({ ariaLabel }: { ariaLabel: string }) {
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
      strokeLinejoin="round"
    >
      <rect x="2" y="5" width="20" height="14" rx="1" />
      <path d="M5 8h5v8H5zM13 8l6 0-2 8h-4z" />
    </svg>
  );
}
