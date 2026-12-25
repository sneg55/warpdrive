import type React from "react";
import { cn } from "@/lib/utils";

const CARD = "rounded-lg border bg-card text-card-foreground shadow-sm";

export function NarrowCard({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}): React.ReactNode {
  return (
    <div className={cn(CARD, "mx-auto w-full max-w-lg p-5 sm:p-8", className)}>{children}</div>
  );
}

export function SplitCard({
  details,
  children,
}: {
  details: React.ReactNode;
  children: React.ReactNode;
}): React.ReactNode {
  return (
    <div className={cn(CARD, "mx-auto w-full max-w-4xl md:flex")}>
      <div className="min-w-0 border-b p-4 sm:p-6 md:w-60 md:shrink-0 md:border-r md:border-b-0 lg:w-72">
        {details}
      </div>
      <div className="min-w-0 p-4 sm:p-6 md:flex-1">{children}</div>
    </div>
  );
}
