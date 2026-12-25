import { SCHEDULING_LIMITS } from "@/constants/scheduling";
import type { ParsedLinkInput } from "./schemas";

export function linkColumns(input: ParsedLinkInput, ownerZone: string) {
  if (input.kind === "general") return { ...input, offeredStarts: null };
  return {
    ...input,
    timeZone: ownerZone,
    weeklyHours: null,
    bufferBeforeMinutes: SCHEDULING_LIMITS.bufferDefaultMinutes,
    bufferAfterMinutes: SCHEDULING_LIMITS.bufferDefaultMinutes,
    minimumNoticeMinutes: SCHEDULING_LIMITS.minimumNoticeDefaultMinutes,
    daysAhead: SCHEDULING_LIMITS.daysAheadDefault,
    openFrom: null,
    openUntil: null,
  };
}
