"use client";
import type React from "react";
import { Button } from "@/components/ui/Button";
import { Skeleton } from "@/components/ui/Skeleton";
import type { ActivitySeed } from "@/features/deal-workspace/composer/useActivitySeed";

export function EditorNotReady({
  seed,
  onCancel,
}: {
  seed: Exclude<ActivitySeed, { state: "ready" }>;
  onCancel: () => void;
}): React.ReactNode {
  if (seed.state === "loading") {
    return (
      <div role="status" aria-label="Loading the activity" className="space-y-3 p-2">
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-8 w-72" />
        <Skeleton className="h-24 w-full" />
      </div>
    );
  }
  return (
    <div role="alert" className="flex flex-wrap items-center gap-2 p-2 text-sm">
      <p className="min-w-0 flex-1">The activity could not be loaded.</p>
      <Button variant="outline" size="sm" onClick={onCancel}>
        Cancel
      </Button>
      <Button size="sm" onClick={seed.tryAgain}>
        Try again
      </Button>
    </div>
  );
}
