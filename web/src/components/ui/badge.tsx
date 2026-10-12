import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/lib/utils"

/** U.S. Web Design System tag (usa-tag). Always carries a word, so meaning never rests on colour alone. */
const badgeVariants = cva(
  "usa-tag",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground",
        secondary: "",
        destructive: "bg-destructive text-destructive-foreground",
        outline: "border border-[#565c65] bg-background text-foreground",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
)

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

function Badge({ className, variant, ...props }: BadgeProps) {
  return (
    <span className={cn(badgeVariants({ variant }), className)} {...props} />
  )
}

export { Badge, badgeVariants }
