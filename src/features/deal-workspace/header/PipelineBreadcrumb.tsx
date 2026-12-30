"use client";
import type React from "react";
import { useState } from "react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/Popover";
import { type DealPlace, MoveDealPanel } from "./MoveDealPanel";

interface PipelineBreadcrumbProps extends DealPlace {
  pipelineName: string;
  currentStageName: string | null;
}

export function PipelineBreadcrumb({
  pipelineName,
  currentStageName,
  ...place
}: PipelineBreadcrumbProps): React.ReactNode {
  const [open, setOpen] = useState(false);
  const names = currentStageName === null ? pipelineName : `${pipelineName}, ${currentStageName}`;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        aria-label={`${names}. Change pipeline or stage`}
        className="shrink-0 rounded text-sm text-muted-foreground hover:text-foreground hover:underline"
      >
        <span>{pipelineName}</span>
        {currentStageName !== null && (
          <>
            {" "}
            &rsaquo; <span className="font-medium text-foreground">{currentStageName}</span>
          </>
        )}
      </PopoverTrigger>
      <PopoverContent align="end" aria-label="Move deal" className="w-[28rem] p-4">
        <MoveDealPanel place={place} onClose={() => setOpen(false)} />
      </PopoverContent>
    </Popover>
  );
}
