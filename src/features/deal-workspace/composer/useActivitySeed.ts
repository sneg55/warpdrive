"use client";
import type { EditableActivity } from "@/features/activities/getForEdit";
import { trpc } from "@/lib/trpc-client";

export type ActivitySeed =
  | { state: "loading" }
  | { state: "failed"; tryAgain: () => void }
  | { state: "ready"; activity: EditableActivity };

export function useActivitySeed(activityId: string | null): ActivitySeed | null {
  const stored = trpc.activities.getForEdit.useQuery(
    { id: activityId ?? "" },
    { enabled: activityId !== null, staleTime: 0, gcTime: 0, retry: false },
  );
  if (activityId === null) return null;
  if (stored.data !== undefined) return { state: "ready", activity: stored.data };
  if (stored.isError) return { state: "failed", tryAgain: () => void stored.refetch() };
  return { state: "loading" };
}
