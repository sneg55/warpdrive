"use client";
import type { VariantProps } from "class-variance-authority";
import { forwardRef } from "react";
import { cn } from "@/lib/utils";
import { buttonVariants } from "./buttonVariants";

export { buttonVariants };

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  static?: boolean;
}

const TAP_SCALE =
  "motion-safe:active:not-disabled:scale-[0.96] motion-reduce:active:not-disabled:opacity-80";

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, type, static: isStatic, ...props }, ref) => (
    <button
      ref={ref}
      type={type ?? "button"}
      className={cn(buttonVariants({ variant, size }), isStatic !== true && TAP_SCALE, className)}
      {...props}
    />
  ),
);
Button.displayName = "Button";
