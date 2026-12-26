import type { ImportSource } from "@/constants/importSources";
import type { ImportStatus } from "@/constants/importStatus";
import { importBatches } from "@/db/schema";
import type { withTestDb } from "@/db/testing";
import type { ImportTarget } from "@/features/import/wizardState";
import type { PermSetUser } from "@/features/permissions/effective";

export type SetupTestDb = Parameters<Parameters<typeof withTestDb>[0]>[0];

export const signal = new AbortController().signal;

export function actorOf(
  id: string,
  type: PermSetUser["type"],
  flags: PermSetUser["flags"] = new Set(),
): PermSetUser {
  return { id, type, isActive: true, groupIds: new Set(), flags };
}

export async function addBatch(
  db: SetupTestDb,
  createdBy: string,
  batch: { source: ImportSource; target: ImportTarget; status: ImportStatus; undoneAt?: Date },
): Promise<void> {
  await db.insert(importBatches).values({
    createdBy,
    filename: `${batch.target}.csv`,
    source: batch.source,
    targetEntity: batch.target,
    status: batch.status,
    undoneAt: batch.undoneAt ?? null,
  });
}

export const PIPEDRIVE_TARGETS: readonly ImportTarget[] = [
  "organization",
  "person",
  "lead",
  "deal",
  "activity",
  "note",
];
