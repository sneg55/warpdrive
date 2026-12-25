import type { Activity } from "@/db/schema";

const MS_PER_MINUTE = 60_000;
const MINUTES_PER_DAY = 1440;

export function resolveEndAt(
  current: Pick<Activity, "dueAt" | "endAt">,
  input: { dueAt?: string | null; endAt?: string | null },
): Date | null | undefined {
  if (input.endAt !== undefined) return input.endAt === null ? null : new Date(input.endAt);
  if (input.dueAt === undefined || input.dueAt === null) return undefined;
  if (current.dueAt === null || current.endAt === null) return undefined;
  const shiftMs = new Date(input.dueAt).getTime() - current.dueAt.getTime();
  return new Date(current.endAt.getTime() + shiftMs);
}

export function lengthToNewEnd(
  current: Pick<Activity, "dueAt">,
  input: { dueAt?: string | null; endAt?: string | null; durationMinutes?: number | null },
): number | null | undefined {
  const onlyTheEnd = input.dueAt === undefined && input.durationMinutes === undefined;
  if (!onlyTheEnd || input.endAt == null || current.dueAt === null) return undefined;
  const endMs = new Date(input.endAt).getTime();
  const minutes = Math.round((endMs - current.dueAt.getTime()) / MS_PER_MINUTE);
  return minutes > 0 && minutes < MINUTES_PER_DAY ? minutes : null;
}
