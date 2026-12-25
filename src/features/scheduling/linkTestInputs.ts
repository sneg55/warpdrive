import type { WeeklyHours } from "@/constants/scheduling";
import type { LinkInput } from "./schemas";

export const emptyWeek: WeeklyHours = { 1: [], 2: [], 3: [], 4: [], 5: [], 6: [], 7: [] };
export const nineToFive = { startMinute: 540, endMinute: 1020 };
export const weekWithMonday: WeeklyHours = { ...emptyWeek, 1: [nineToFive] };

export const inDays = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString();

export function generalInput(activityTypeId: string) {
  return {
    kind: "general",
    meetingName: "Intro call",
    activityTypeId,
    timeZone: "Europe/Berlin",
    weeklyHours: weekWithMonday,
  } satisfies LinkInput;
}

export function specificInput(activityTypeId: string, offeredStarts: string[] = [inDays(3)]) {
  return {
    kind: "specific",
    meetingName: "Pricing review",
    activityTypeId,
    offeredStarts,
  } satisfies LinkInput;
}
