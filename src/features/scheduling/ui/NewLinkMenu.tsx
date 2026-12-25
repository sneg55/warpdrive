"use client";
import { ChevronDown, Plus } from "lucide-react";
import type React from "react";
import { Button } from "@/components/ui/Button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { LINK_KIND } from "@/constants/scheduling";
import type { LinkKind } from "./linkDraft";
import { SCHEDULER_STRINGS } from "./strings";

export function NewLinkMenu({
  disabled,
  reasonId,
  onChoose,
}: {
  disabled: boolean;
  reasonId: string;
  onChoose: (kind: LinkKind) => void;
}): React.ReactNode {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button size="sm" disabled={disabled} aria-describedby={disabled ? reasonId : undefined}>
          <Plus className="size-4" aria-hidden="true" />
          {SCHEDULER_STRINGS.newLink}
          <ChevronDown className="size-4" aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {LINK_KIND.map((kind) => (
          <DropdownMenuItem key={kind} onSelect={() => onChoose(kind)}>
            {SCHEDULER_STRINGS.sections[kind]}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
