import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 rounded-full text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3048a4] disabled:pointer-events-none disabled:opacity-50",
  {
    variants: {
      variant: {
        default: "bg-[#171719] text-white hover:bg-[#343438]",
        outline: "border border-[#dedfe2] bg-white text-[#242529] hover:bg-[#f5f6f8]",
        ghost: "bg-transparent text-[#535861] hover:bg-[#f1f2f4]",
        secondary: "bg-[#eef0f8] text-[#3048a4] hover:bg-[#e1e5f3]",
      },
      size: {
        default: "min-h-10 px-5 py-2",
        sm: "min-h-8 px-3 text-xs",
        lg: "min-h-12 px-6",
        icon: "size-10 p-0",
      },
    },
    defaultVariants: { variant: "default", size: "default" },
  },
);

export type ButtonProps = React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & { asChild?: boolean };

export function Button({ className, variant, size, asChild = false, ...props }: ButtonProps) {
  const Component = asChild ? Slot : "button";
  return <Component className={cn(buttonVariants({ variant, size }), className)} {...props} />;
}
