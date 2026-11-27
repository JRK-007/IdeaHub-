import * as React from "react"
import { Slot } from "@radix-ui/react-slot"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/lib/utils"

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-medium ring-offset-background transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default: "bg-primary text-white hover:bg-primary/90 dark:bg-primary dark:text-white dark:hover:bg-primary/90",
        destructive:
          "bg-destructive text-white hover:bg-destructive/90 dark:bg-destructive dark:text-white dark:hover:bg-destructive/90",
        outline:
          "border-2 border-input bg-background text-black hover:bg-accent hover:text-black hover:border-primary dark:bg-background dark:text-white dark:border-input dark:hover:bg-accent dark:hover:text-white",
        secondary:
          "bg-secondary text-black hover:bg-secondary/80 dark:bg-secondary dark:text-white dark:hover:bg-secondary/80",
        ghost: "text-black hover:bg-accent hover:text-black dark:text-white dark:hover:bg-accent dark:hover:text-white",
        link: "text-primary underline-offset-4 hover:underline dark:text-primary-glow",
        hero: "bg-primary text-white font-semibold shadow-glow hover:shadow-elegant transform hover:scale-105 transition-all duration-300 dark:bg-primary dark:text-white dark:hover:shadow-elegant",
        success: "bg-success text-white hover:shadow-lg transform hover:scale-105 transition-all duration-300 dark:bg-success dark:text-white dark:hover:shadow-lg",
        info: "bg-info text-white hover:shadow-lg transform hover:scale-105 transition-all duration-300 dark:bg-info dark:text-white dark:hover:shadow-lg",
        glow: "bg-gradient-primary text-white font-semibold shadow-glow hover:shadow-glow hover:scale-105 transition-all duration-200 dark:bg-gradient-primary dark:text-white dark:hover:shadow-glow",
      },
      size: {
        default: "h-10 px-4 py-2",
        sm: "h-9 rounded-md px-3",
        lg: "h-11 rounded-md px-8",
        icon: "h-10 w-10",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : "button"
    return (
      <Comp
        className={cn(buttonVariants({ variant, size, className }))}
        ref={ref}
        {...props}
      />
    )
  }
)
Button.displayName = "Button"

export { Button, buttonVariants }
