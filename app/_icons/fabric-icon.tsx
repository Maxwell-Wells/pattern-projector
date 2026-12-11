export default function FabricIcon({ ariaLabel }: { ariaLabel: string }) {
  // Material Symbols "texture" (Apache 2.0)
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      height="24px"
      viewBox="0 -960 960 960"
      width="24px"
      fill="currentColor"
      aria-label={ariaLabel}
    >
      <path d="M144-144q-11-11-14-24t1-27l627-627q14-4 27-1t24 14q11 11 14 24t-1 27L195-131q-14 4-27 1t-24-14Zm-24-256v-114l394-394h114L120-400Zm0-320v-40q0-33 23.5-56.5T200-840h40L120-720Zm600 600 120-120v40q0 33-23.5 56.5T760-120h-40Zm-274 0 394-394v114L560-120H446Z" />
    </svg>
  );
}
