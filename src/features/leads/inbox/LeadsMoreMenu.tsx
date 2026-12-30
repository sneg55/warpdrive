"use client";
import { Ellipsis, LoaderCircle } from "lucide-react";
import type React from "react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ICON_BUTTON } from "@/constants/formStyles";

export function LeadsMoreMenu({
  exporting,
  onExport,
}: {
  exporting: boolean;
  onExport: () => void;
}): React.ReactNode {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger aria-label="More actions" className={ICON_BUTTON}>
        {exporting ? (
          <LoaderCircle
            aria-hidden="true"
            className="h-4 w-4 animate-spin motion-reduce:animate-none"
          />
        ) : (
          <Ellipsis aria-hidden="true" className="h-4 w-4" />
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-44">
        <DropdownMenuItem disabled={exporting} onSelect={onExport}>
          {exporting ? "Exporting..." : "Export leads"}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
