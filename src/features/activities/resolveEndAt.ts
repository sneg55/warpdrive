import type { Activity } from "@/db/schema";

const MS_PER_MINUTE = 60_000;
const MINUTES_PER_DAY = 1440;

interface TimesSent {
  dueAt?: string | null;
  endAt?: string | null;
  durationMinutes?: number | null;
}

export function resolveEndAt(
  current: Pick<Activity, "dueAt" | "endAt">,
  input: TimesSent,
): Date | null | undefined {
  if (input.endAt !== undefined) return input.endAt === null ? null : new Date(input.endAt);
  if (input.dueAt === null || current.dueAt === null || current.endAt === null) return undefined;
  const start = input.dueAt === undefined ? current.dueAt : new Date(input.dueAt);
  if (input.durationMinutes != null) {
    return new Date(start.getTime() + input.durationMinutes * MS_PER_MINUTE);
  }
  if (input.dueAt === undefined) return undefined;
  return new Date(current.endAt.getTime() + start.getTime() - current.dueAt.getTime());
}

export function lengthToNewEnd(
  current: Pick<Activity, "dueAt">,
  input: TimesSent,
): number | null | undefined {
  const onlyTheEnd = input.dueAt === undefined && input.durationMinutes === undefined;
  if (!onlyTheEnd || input.endAt == null || current.dueAt === null) return undefined;
  const endMs = new Date(input.endAt).getTime();
  const minutes = Math.round((endMs - current.dueAt.getTime()) / MS_PER_MINUTE);
  return minutes > 0 && minutes < MINUTES_PER_DAY ? minutes : null;
}
