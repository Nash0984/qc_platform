import * as React from "react";

import { cn } from "@/lib/utils";

/** U.S. Web Design System text area. */
const Textarea = React.forwardRef<
  HTMLTextAreaElement,
  React.ComponentProps<"textarea">
>(({ className, ...props }, ref) => (
  <textarea
    className={cn(
      "usa-textarea",
      props["aria-invalid"] && "usa-input--error",
      className,
    )}
    ref={ref}
    {...props}
  />
));
Textarea.displayName = "Textarea";

export { Textarea };
