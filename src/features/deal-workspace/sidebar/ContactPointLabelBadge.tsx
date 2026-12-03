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
import { cn } from "@/lib/utils";
import type { ContactPointKind } from "./ContactPointsField";

const KIND_LABELS: Record<ContactPointKind, readonly string[]> = {
  Email: EMAIL_LABELS,
  Phone: PHONE_LABELS,
};

const BADGE_BASE =
  "ml-2 inline-flex shrink-0 items-center rounded-full border border-gray-200 px-2 py-0.5 text-xs font-medium text-gray-800 transition-[filter] duration-150 hover:brightness-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none";

const BADGE_BG: Record<string, string> = {
  Work: "bg-yellow-100",
  Mobile: "bg-blue-100",
  Home: "bg-green-100",
  Other: "bg-orange-100",
};

const FALLBACK_BG = "bg-gray-100";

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
          className={cn(BADGE_BASE, BADGE_BG[displayed] ?? FALLBACK_BG)}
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
