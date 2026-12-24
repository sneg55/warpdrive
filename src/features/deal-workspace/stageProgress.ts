import { calendarDaysBetween } from "@/lib/calendarDays";
import { rotAnchor } from "@/lib/rotAnchor";

type StageRow = { id: string; name: string; order: number; rottingDays: number | null };
type DealLike = { stageId: string; stageEnteredAt: Date; lastActivityAt: Date | null };

export type StageChip = {
  id: string;
  name: string;
  current: boolean;
  passed: boolean;
  days: number;
};

export type StageProgress = {
  chips: StageChip[];
  daysInStage: number;
  rotting: boolean;
};

export function timeInStageDays(stageEnteredAt: Date, now: Date, zone: string): number {
  return Math.max(0, calendarDaysBetween(stageEnteredAt, now, zone));
}

export function buildStageProgress(
  deal: DealLike,
  stages: StageRow[],
  now: Date,
  zone: string,
): StageProgress {
  const ordered = [...stages].sort((a, b) => a.order - b.order);
  const currentIndex = ordered.findIndex((s) => s.id === deal.stageId);
  const daysInStage = timeInStageDays(deal.stageEnteredAt, now, zone);
  const idleDays = timeInStageDays(rotAnchor(deal.stageEnteredAt, deal.lastActivityAt), now, zone);
  const threshold = ordered[currentIndex]?.rottingDays ?? null;
  return {
    chips: ordered.map((s, i) => ({
      id: s.id,
      name: s.name,
      current: i === currentIndex,
      passed: i < currentIndex,
      days: i === currentIndex ? daysInStage : 0,
    })),
    daysInStage,
    rotting: threshold !== null && idleDays > threshold,
  };
}
