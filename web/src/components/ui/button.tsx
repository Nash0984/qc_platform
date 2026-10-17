import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";

/** U.S. Web Design System buttons (usa-button). Every button is at least 44 pixels tall. "ghost" and "link" look like a text link. */
const buttonVariants = cva(
  "usa-button mr-0 w-auto gap-2 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default: "",
        destructive: "usa-button--secondary",
        outline: "usa-button--outline",
        secondary: "usa-button--base",
        ghost: "usa-button--unstyled",
        link: "usa-button--unstyled",
      },
      size: {
        default: "min-h-11",
        sm: "min-h-11 text-sm",
        lg: "usa-button--big min-h-11",
        icon: "min-h-11 min-w-11 px-0",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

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
