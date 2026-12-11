/** A test square with diagonals and a ruler edge. */
export default function TestKitIcon({ ariaLabel }: { ariaLabel: string }) {
  return (
    <svg
      aria-label={ariaLabel}
      xmlns="http://www.w3.org/2000/svg"
      height="24"
      viewBox="0 0 24 24"
      width="24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
    >
      <rect x="4" y="4" width="13" height="13" />
      <path d="M4 4l13 13M17 4L4 17M10.5 4v13M4 10.5h13" strokeWidth="1" />
      <path d="M4 20.5h16M4 19v3M8 20v1.5M12 19v3M16 20v1.5M20 19v3" />
    </svg>
  );
}
