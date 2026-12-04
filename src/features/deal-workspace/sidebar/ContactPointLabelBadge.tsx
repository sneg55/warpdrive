"use client";
import type React from "react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { EMAIL_LABELS, PHONE_LABELS } from "@/constants/contactPointLabels";
import { LABEL_COLOR_CLASSES } from "@/constants/labelColors";
import { cn } from "@/lib/utils";
import type { ContactPointKind } from "./ContactPointsField";

const KIND_LABELS: Record<ContactPointKind, readonly string[]> = {
  Email: EMAIL_LABELS,
  Phone: PHONE_LABELS,
};

const BADGE_BASE =
  "ml-2 inline-flex shrink-0 items-center rounded-full border px-2 py-0.5 text-xs font-medium transition-[filter] duration-150 hover:brightness-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none";

const BADGE_COLORS: Record<string, string> = {
  Work: LABEL_COLOR_CLASSES.yellow,
  Mobile: LABEL_COLOR_CLASSES.blue,
  Home: LABEL_COLOR_CLASSES.green,
  Other: LABEL_COLOR_CLASSES.orange,
};

const FALLBACK_COLORS = LABEL_COLOR_CLASSES.gray;

function canonicalLabel(raw: string, kind: ContactPointKind): string {
  const folded = raw.trim().toLowerCase();
  return KIND_LABELS[kind].find((l) => l.toLowerCase() === folded) ?? raw.trim();
}

export function ContactPointLabelBadge({
  label,
  kind,
  ariaLabel,
  onChange,
}: {
  label: string;
  kind: ContactPointKind;
  ariaLabel: string;
  onChange: (label: string) => void;
}): React.ReactNode {
  const displayed = canonicalLabel(label, kind);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label={ariaLabel}
          className={cn(BADGE_BASE, BADGE_COLORS[displayed] ?? FALLBACK_COLORS)}
        >
          {displayed}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        <DropdownMenuRadioGroup value={displayed} onValueChange={onChange}>
          {KIND_LABELS[kind].map((l) => (
            <DropdownMenuRadioItem key={l} value={l}>
              {l}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
