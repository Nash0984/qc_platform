import * as React from "react";

import { cn } from "@/lib/utils";

/** U.S. Web Design System text input. Turns red when the field is marked invalid. */
const Input = React.forwardRef<HTMLInputElement, React.ComponentProps<"input">>(
  ({ className, type, ...props }, ref) => (
    <input
      type={type}
      className={cn(
        "usa-input",
        props["aria-invalid"] && "usa-input--error",
        className,
      )}
      ref={ref}
      {...props}
    />
  ),
);
Input.displayName = "Input";

export { Input };
