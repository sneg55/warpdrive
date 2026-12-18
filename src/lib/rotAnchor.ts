export function rotAnchor(stageEnteredAt: Date, lastActivityAt: Date | null): Date {
  if (lastActivityAt === null) return stageEnteredAt;
  return lastActivityAt.getTime() > stageEnteredAt.getTime() ? lastActivityAt : stageEnteredAt;
}
