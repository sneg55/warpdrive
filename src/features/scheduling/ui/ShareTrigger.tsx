"use client";
import { CalendarClock, ChevronDown, LoaderCircle } from "lucide-react";
import { forwardRef, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { TOOLBAR_BUTTON_CLASS } from "@/features/email/composer/composer.constants";
import { cn } from "@/lib/utils";
import { SCHEDULER_STRINGS } from "./strings";

export type ShareAppearance = "toolbar" | "deal" | "person";

const LABEL_FROM_WIDTH = {
  deal: "sr-only @min-[68rem]:not-sr-only",
  person: "sr-only @min-[36rem]:not-sr-only",
} as const;

const SPIN = "animate-spin motion-reduce:animate-none";
const TOOLTIP_DELAY_MS = 300;

interface ShareTriggerProps {
  appearance: ShareAppearance;
  pending: boolean;
}

const HeaderTrigger = forwardRef<
  HTMLButtonElement,
  { appearance: "deal" | "person"; pending: boolean }
>(({ appearance, pending }, ref) => {
  const [tip, setTip] = useState(false);
  const label = useRef<HTMLSpanElement>(null);
  const Icon = pending ? LoaderCircle : CalendarClock;
  return (
    <TooltipProvider delayDuration={TOOLTIP_DELAY_MS}>
      <Tooltip
        open={tip}
        onOpenChange={(next: boolean) => setTip(next && (label.current?.offsetWidth ?? 0) <= 1)}
      >
        <TooltipTrigger asChild>
          <DropdownMenuTrigger asChild>
            <Button
              ref={ref}
              variant="outline"
              size="sm"
              aria-busy={pending}
              aria-disabled={pending}
              className="aria-disabled:opacity-60"
            >
              <Icon className={cn("size-4", pending && SPIN)} aria-hidden="true" />
              <span ref={label} className={LABEL_FROM_WIDTH[appearance]}>
                {SCHEDULER_STRINGS.title}
              </span>
              <ChevronDown className="size-4" aria-hidden="true" />
            </Button>
          </DropdownMenuTrigger>
        </TooltipTrigger>
        <TooltipContent>{SCHEDULER_STRINGS.title}</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
});
HeaderTrigger.displayName = "HeaderTrigger";

export const ShareTrigger = forwardRef<HTMLButtonElement, ShareTriggerProps>(
  ({ appearance, pending }, ref) => {
    if (appearance !== "toolbar") {
      return <HeaderTrigger ref={ref} appearance={appearance} pending={pending} />;
    }
    return (
      <DropdownMenuTrigger
        ref={ref}
        aria-busy={pending}
        aria-disabled={pending}
        className={cn(
          TOOLBAR_BUTTON_CLASS,
          "inline-flex items-center gap-1 aria-disabled:opacity-60",
        )}
      >
        {pending && <LoaderCircle className={cn("size-3", SPIN)} aria-hidden="true" />}
        {SCHEDULER_STRINGS.title}
      </DropdownMenuTrigger>
    );
  },
);
ShareTrigger.displayName = "ShareTrigger";
