"use client";
import type React from "react";
import { cn } from "@/lib/utils";
import { useVersion } from "./useVersion";

const SHORT_SHA_LENGTH = 7;
const LINE_CLASS = "block px-2 pb-1 text-xs text-muted-foreground";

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
  if (data.currentReleaseUrl === null) {
    return <span className={LINE_CLASS}>{label}</span>;
  }
  return (
    <a
      className={cn(LINE_CLASS, "underline-offset-2 hover:underline")}
      href={data.currentReleaseUrl}
      target="_blank"
      rel="noopener noreferrer"
    >
      {label}
    </a>
  );
}
