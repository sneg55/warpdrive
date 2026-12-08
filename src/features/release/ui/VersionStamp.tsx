"use client";
import type React from "react";
import { DropdownMenuItem, DropdownMenuSeparator } from "@/components/ui/dropdown-menu";
import { useVersion } from "./useVersion";

const SHORT_SHA_LENGTH = 7;
const LINE_CLASS = "px-2 py-1.5 text-xs text-muted-foreground";

function versionLabel(current: string): string {
  return current === "dev" ? "dev" : `v${current}`;
}

function stampLabel(current: string, commit: string | null): string {
  let label = `Warpdrive ${versionLabel(current)}`;
  if (commit !== null) label += ` · ${commit.slice(0, SHORT_SHA_LENGTH)}`;
  return label;
}

export function VersionStamp(): React.ReactNode {
  const { data } = useVersion();
  if (data === undefined) return null;
  const label = stampLabel(data.current, data.commit);
  return (
    <>
      <DropdownMenuSeparator />
      {data.currentReleaseUrl === null ? (
        <span className={`block ${LINE_CLASS}`}>{label}</span>
      ) : (
        <DropdownMenuItem asChild className={LINE_CLASS}>
          <a href={data.currentReleaseUrl} target="_blank" rel="noopener noreferrer">
            {label}
          </a>
        </DropdownMenuItem>
      )}
    </>
  );
}
