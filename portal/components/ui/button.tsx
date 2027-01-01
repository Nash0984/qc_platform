import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";

const USWDS_BUTTON =
  "usa-button mr-0 w-auto gap-2 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0";

/** U.S. Web Design System buttons (usa-button). Every button is at least 44 pixels tall. "ghost" and "link" look like a text link. "plain" with size "none" renders a button without USWDS button styling. */
const buttonVariants = cva("", {
  variants: {
    variant: {
      default: USWDS_BUTTON,
      destructive: `${USWDS_BUTTON} usa-button--secondary`,
      outline: `${USWDS_BUTTON} usa-button--outline`,
      secondary: `${USWDS_BUTTON} usa-button--base`,
      ghost: `${USWDS_BUTTON} usa-button--unstyled`,
      link: `${USWDS_BUTTON} usa-button--unstyled`,
      plain: "",
    },
    size: {
      default: "min-h-11",
      sm: "min-h-11 text-sm",
      lg: "usa-button--big min-h-11",
      icon: "min-h-11 min-w-11 px-0",
      none: "",
    },
  },
  defaultVariants: {
    variant: "default",
    size: "default",
  },
});

export interface ButtonProps
  extends
    React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : "button";
    return (
      <Comp
        className={cn(buttonVariants({ variant, size, className }))}
        ref={ref}
        {...props}
      />
    );
  },
);
Button.displayName = "Button";

export { Button, buttonVariants };
