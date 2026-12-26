import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-xl text-sm font-semibold transition-[background-color,box-shadow,translate] duration-150 disabled:pointer-events-none disabled:opacity-50 active:translate-y-0.5 [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground shadow-[inset_0_-3px_0_rgb(13_24_90/0.38)] hover:bg-[#2c46ae] active:shadow-none",
        destructive: "bg-destructive text-destructive-foreground shadow-[inset_0_-3px_0_rgb(80_10_5/0.35)] hover:bg-[#98201a] active:shadow-none",
        outline: "bg-card text-ink shadow-[inset_0_0_0_1.5px_var(--sky-deep),inset_0_-3px_0_var(--sky-deep)] hover:bg-primary-soft active:shadow-[inset_0_0_0_1.5px_var(--sky-deep)]",
        secondary: "bg-secondary text-secondary-foreground shadow-[inset_0_-3px_0_rgb(53_82_196/0.18)] hover:bg-[#cfdcff]",
        ghost: "hover:bg-accent",
        sun: "bg-sun text-ink shadow-[inset_0_-3px_0_rgb(150_95_0/0.45)] hover:bg-[#ffd152] active:shadow-none",
        link: "text-primary underline-offset-4 hover:underline",
      },
      size: {
        default: "h-10 px-4 py-2",
        sm: "h-8 rounded-lg px-3 text-[13px]",
        lg: "h-12 rounded-xl px-6 text-base",
        icon: "h-10 w-10",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

function Button({
  className,
  variant,
  size,
  asChild = false,
  ...props
}: React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot : "button";
  return (
    <Comp
      data-slot="button"
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  );
}

export { Button, buttonVariants };
