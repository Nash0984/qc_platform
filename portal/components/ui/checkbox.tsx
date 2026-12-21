import * as React from "react";

import { cn } from "@/lib/utils";

type CheckedState = boolean | "indeterminate";

export interface CheckboxProps extends Omit<
  React.ComponentProps<"input">,
  "type" | "checked" | "defaultChecked" | "onChange" | "className"
> {
  checked?: CheckedState;
  defaultChecked?: boolean;
  onCheckedChange?: (checked: boolean) => void;
  /** Classes for the box (the wrapper), as before. */
  className?: string;
}

/**
 * U.S. Web Design System checkbox (usa-checkbox). The real input sits over the 24px box and takes every click,
 * so a label around it or a Label beside it (htmlFor) names it, the Space key toggles it and a screen reader
 * announces it as a checkbox with no script. The box, check mark and focus ring are the USWDS label's ::before.
 * `data-state` stays on the input because the app's tests find a checkbox by it. The role comes from type="checkbox".
 */
const Checkbox = React.forwardRef<HTMLInputElement, CheckboxProps>(
  ({ className, checked, onCheckedChange, ...props }, ref) => {
    const own = React.useRef<HTMLInputElement | null>(null);
    React.useEffect(() => {
      if (own.current) own.current.indeterminate = checked === "indeterminate";
    }, [checked]);
    const setRef = (el: HTMLInputElement | null) => {
      own.current = el;
      if (typeof ref === "function") ref(el);
      else if (ref) ref.current = el;
    };
    return (
      <span
        className={cn(
          "usa-checkbox relative inline-block h-6 w-6 shrink-0 bg-transparent align-middle",
          className,
        )}
      >
        <input
          {...props}
          ref={setRef}
          type="checkbox"
          className="usa-checkbox__input absolute inset-0 left-0 right-auto z-10 m-0 h-full w-full cursor-pointer opacity-0 disabled:cursor-not-allowed"
          data-state={
            checked === "indeterminate"
              ? "indeterminate"
              : checked
                ? "checked"
                : "unchecked"
          }
          {...(checked === undefined ? {} : { checked: checked === true })}
          onChange={(e) => onCheckedChange?.(e.target.checked)}
        />
        <span
          className="usa-checkbox__label m-0 block h-6 w-6 p-0"
          aria-hidden="true"
        />
      </span>
    );
  },
);
Checkbox.displayName = "Checkbox";

export { Checkbox };
