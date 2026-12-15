import React, { ReactElement } from "react";

export default function Tooltip({
  children,
  className,
  description,
  visible = false,
  disabled = false,
  top = false,
  right = false,
}: {
  children: ReactElement;
  className?: string | undefined;
  description: string;
  visible?: boolean;
  disabled?: boolean;
  top?: boolean;
  /** Show to the right of the element (for the side-menu rail). */
  right?: boolean;
}) {
  return (
    <div
      className={`${className ?? ""} relative flex flex-col items-center group `}
    >
      {children}
      {!disabled && right && (
        <div
          aria-hidden="true"
          className={`absolute z-20 left-full top-1/2 -translate-y-1/2 ml-3 items-center group-hover:flex group-[:has(:focus-visible)]:flex ${visible ? "flex" : "hidden"}`}
        >
          <div className="w-3 h-3 -mr-2 rotate-45 bg-gray-800"></div>
          <span className="relative p-2 text-xs leading-4 text-white bg-gray-800 rounded w-max max-w-[16rem]">
            {description}
          </span>
        </div>
      )}
      {!disabled && !right && (
        <div
          aria-hidden="true"
          className={`absolute z-20 top-7 flex-col items-center mt-6 group-hover:flex group-[:has(:focus-visible)]:flex ${visible ? "flex" : "hidden"}`}
        >
          {top ? (
            <>
              <div className="bg-gray-800 absolute bottom-[60px] left-1/2 w-3 h-3 -translate-x-1/2 rotate-45"></div>
              <span className="absolute bottom-16 p-2 text-xs leading-4 text-white bg-gray-800 rounded text-center">
                {description}
              </span>
            </>
          ) : (
            <>
              <div className="w-3 h-3 -mb-2 rotate-45 bg-gray-800"></div>
              <span className="relative p-2 text-xs leading-4 text-white bg-gray-800 rounded text-center">
                {description}
              </span>
            </>
          )}
        </div>
      )}
    </div>
  );
}
