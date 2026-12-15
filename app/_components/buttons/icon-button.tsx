import { IconButtonStateClass } from "@/_components/theme/colors";
import {
  AriaAttributes,
  KeyboardEventHandler,
  MouseEventHandler,
  PointerEventHandler,
} from "react";

export function IconButton({
  children,
  disabled,
  className,
  onClick,
  href,
  name,
  active,
  onPointerDown,
  onPointerUp,
  onKeyDown,
  style,
  border,
  ariaLabel,
  ariaPressed,
  id,
  focusableWhenDisabled = false,
  ...aria
}: {
  children: any;
  disabled?: boolean;
  className?: string;
  onClick?: MouseEventHandler<HTMLButtonElement>;
  href?: string;
  name?: string;
  active?: boolean;
  onPointerDown?: PointerEventHandler<HTMLButtonElement>;
  onPointerUp?: PointerEventHandler<HTMLButtonElement>;
  onKeyDown?: KeyboardEventHandler<HTMLButtonElement>;
  style?: React.CSSProperties;
  border?: boolean;
  /** Accessible name. Icon buttons have no visible text, so set this. */
  ariaLabel?: string;
  /** Set for on/off toggle buttons. */
  ariaPressed?: boolean;
  id?: string;
  /**
   * Keep a disabled button focusable (aria-disabled instead of disabled), so
   * keyboard and screen-reader users can reach its tooltip explaining why.
   */
  focusableWhenDisabled?: boolean;
} & AriaAttributes) {
  // Placeholder for multiple color options in the future
  // Add other options to IconButtonColor in theme/styles.ts and
  // implement logic here
  let colorClasses = `hover:bg-gray-300 focus:ring-blue-300 dark:hover:bg-gray-700 dark:focus:ring-blue-800 ${IconButtonStateClass.DEFAULT}`;
  if (disabled) {
    colorClasses = IconButtonStateClass.DISABLED;
  } else if (active) {
    colorClasses = IconButtonStateClass.ACTIVE;
  }

  const defaultClasses =
    "icon-btn bg-white dark:bg-black cursor-pointer focus:ring-4 focus:outline-none rounded-full p-2.5";

  const borderClasses =
    border && disabled
      ? "border border-2 border-gray-400 dark:border-gray-600"
      : "border border-2 border-black dark:border-white";

  return href ? (
    <a
      className={`${className || ""} ${defaultClasses} ${colorClasses} ${border && borderClasses}`}
      href={href}
      aria-label={ariaLabel}
      id={id}
      {...aria}
    >
      {children}
    </a>
  ) : (
    <button
      type="button"
      name={name}
      id={id}
      className={`${defaultClasses} ${colorClasses} ${className || ""} ${border && borderClasses}`}
      onClick={disabled && focusableWhenDisabled ? undefined : onClick}
      disabled={disabled && !focusableWhenDisabled}
      aria-disabled={disabled && focusableWhenDisabled ? true : undefined}
      onPointerDown={onPointerDown}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onKeyDown={onKeyDown}
      style={style}
      aria-label={ariaLabel}
      aria-pressed={ariaPressed}
      {...aria}
    >
      {children}
    </button>
  );
}
