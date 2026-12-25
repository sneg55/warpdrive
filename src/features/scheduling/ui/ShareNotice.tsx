"use client";
import type React from "react";
import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/Popover";

export function ShareNotice({
  open,
  onDismiss,
  anchor,
  children,
}: {
  open: boolean;
  onDismiss: () => void;
  anchor: React.ReactNode;
  children: React.ReactNode;
}): React.ReactNode {
  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        if (!next) onDismiss();
      }}
    >
      <PopoverAnchor asChild>
        <span className="inline-flex">{anchor}</span>
      </PopoverAnchor>
      <PopoverContent
        className="w-72 space-y-2 p-3 text-sm"
        onFocusOutside={(event) => event.preventDefault()}
      >
        {children}
      </PopoverContent>
    </Popover>
  );
}
