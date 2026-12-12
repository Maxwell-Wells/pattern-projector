export default function BrushIcon({ ariaLabel }: { ariaLabel: string }) {
  return (
    <svg
      aria-label={ariaLabel}
      xmlns="http://www.w3.org/2000/svg"
      height="24"
      viewBox="0 -960 960 960"
      width="24"
      fill="currentColor"
    >
      <path d="M240-120q-66 0-113-47T80-280q0-33 12-61t38-52q-4-8-6-18t-2-19q0-38 25-69t55-57q-6-8-9-17t-3-19q0-46 33-78.500T290-702l292-292 28 28q23 23 23 56t-23 56l-29 29 142 142q16 16 14 40t-20 40L503-282q-12 12-27 18t-31 6H240Zm0-80h205l-24-24 218-218-151-150-250 250q-23 0-43 15t-20 37q0 8 3 16t10 14l-48 62q-19 0-34 14.500T246-342q0 22 17 38t43 16h-66Z" />
    </svg>
  );
}
