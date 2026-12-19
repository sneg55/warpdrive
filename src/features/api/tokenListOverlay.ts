export type PendingRevocations = ReadonlyMap<string, string>;

export function unconfirmedCreates<T extends { id: string }>(
  serverRows: readonly T[],
  pendingRows: readonly T[],
): T[] {
  const serverIds = new Set(serverRows.map((row) => row.id));
  return pendingRows.filter((row) => !serverIds.has(row.id));
}

export function mergePendingCreates<T extends { id: string }>(
  serverRows: readonly T[],
  pendingRows: readonly T[],
): T[] {
  return [...unconfirmedCreates(serverRows, pendingRows), ...serverRows];
}

export function applyPendingRevocations<T extends { id: string; revokedAtIso: string | null }>(
  rows: readonly T[],
  revokedAt: PendingRevocations,
): T[] {
  return rows.map((row) => {
    const pending = revokedAt.get(row.id);
    if (pending === undefined || row.revokedAtIso !== null) return row;
    return { ...row, revokedAtIso: pending };
  });
}
