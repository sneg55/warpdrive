"use client";
import { SCHEDULING_LIMITS } from "@/constants/scheduling";
import { trpc } from "@/lib/trpc-client";
import type { Interval } from "../slots";
import { SCHEDULER_STRINGS } from "./strings";
import { mergeBusy, weekOf, weekRange } from "./weekTimes";

const T = SCHEDULER_STRINGS.grid;
const LONGEST_MEETING_MS = SCHEDULING_LIMITS.durationMaxMinutes * 60_000;

interface OwnerBusy {
  busy: Interval[];
  checking: boolean;
  warning: string | null;
}

function rangeIncludingLastMeeting(week: string, zone: string): { from: string; to: string } {
  const { from, to } = weekRange(weekOf(week), zone);
  return { from, to: new Date(Date.parse(to) + LONGEST_MEETING_MS).toISOString() };
}

export function useOwnerBusy({
  weeks,
  zone,
  linkId,
}: {
  weeks: string[];
  zone: string;
  linkId: string | null;
}): OwnerBusy {
  const answers = trpc.useQueries((t) =>
    weeks.map((week) =>
      t.scheduling.ownerBusy({ range: rangeIncludingLastMeeting(week, zone), linkId }),
    ),
  );
  const failed = answers.some((answer) => answer.isError);
  const busy = answers.flatMap(({ data }) =>
    [...(data?.warpdrive ?? []), ...(data?.google ?? [])].map(({ start, end }) => ({
      start: new Date(start),
      end: new Date(end),
    })),
  );
  const googleMissing = answers.some(({ data }) => (data?.problem ?? null) !== null);
  return {
    busy: mergeBusy(busy),
    checking: answers.some((answer) => answer.isPending),
    warning: failed ? T.calendarMissing : googleMissing ? T.googleMissing : null,
  };
}
