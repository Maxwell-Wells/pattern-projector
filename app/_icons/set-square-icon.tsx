export default function SetSquareIcon({ ariaLabel }: { ariaLabel: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      height="24px"
      viewBox="0 0 24 24"
      width="24px"
      fill="currentColor"
      aria-label={ariaLabel}
    >
      <path d="M3 21V3l18 18H3Zm2-2h11.2L5 7.8V19Zm2-2v-4.4l4.4 4.4H7Z" />
    </svg>
  );
}
