import { useModalTitleId } from "./modal";

export function ModalTitle({ children }: { children?: any }) {
  const id = useModalTitleId();
  return (
    <h3
      className="px-4 pt-4 text-base font-semibold leading-6 text-gray-900"
      id={id}
    >
      {children}
    </h3>
  );
}
