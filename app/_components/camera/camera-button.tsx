import { Button } from "@/_components/buttons/button";
import { MouseEventHandler } from "react";

/** The shared Button with a disabled state (the shared one has none). */
export function CamButton({
  children,
  onClick,
  disabled,
}: {
  children: any;
  onClick?: MouseEventHandler<HTMLButtonElement>;
  disabled?: boolean;
}) {
  return (
    <Button
      onClick={disabled ? undefined : onClick}
      className={disabled ? "opacity-40 pointer-events-none" : ""}
    >
      {children}
    </Button>
  );
}
