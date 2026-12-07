import { asc, eq, isNull } from "drizzle-orm";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import { lostReasons } from "@/db/schema/lostReasons";
import { settings } from "@/db/schema/system";
import type { DbOrTx } from "@/server/realtime/channelVersions";
import { err, ok, type Result } from "@/types/result";

export interface LostReasonOption {
  id: string;
  name: string;
}

export interface LostReasonPolicy {
  enabled: boolean;
  required: boolean;
  options: LostReasonOption[];
}

export interface LostReasonChoice {
  lostReasonId?: string | null | undefined;
  lostReasonName?: string | null | undefined;
}

export async function listActiveLostReasonOptions(
  db: DbOrTx,
  signal: AbortSignal,
): Promise<LostReasonOption[]> {
  signal.throwIfAborted();
  return db
    .select({ id: lostReasons.id, name: lostReasons.name })
    .from(lostReasons)
    .where(isNull(lostReasons.archivedAt))
    .orderBy(asc(lostReasons.order), asc(lostReasons.createdAt));
}

export async function readLostReasonPolicy(
  db: DbOrTx,
  signal: AbortSignal,
): Promise<LostReasonPolicy> {
  const [options, [row]] = await Promise.all([
    listActiveLostReasonOptions(db, signal),
    db
      .select({ requireLostReason: settings.requireLostReason })
      .from(settings)
      .where(eq(settings.id, true)),
  ]);
  signal.throwIfAborted();
  const enabled = row?.requireLostReason ?? false;
  return { enabled, required: enabled && options.length > 0, options };
}

function activeNames(options: LostReasonOption[]): string {
  return options.map((o) => `"${o.name}"`).join(", ");
}

export async function resolveLostReason(
  db: DbOrTx,
  choice: LostReasonChoice,
  signal: AbortSignal,
): Promise<Result<LostReasonOption | null, AppError>> {
  const policy = await readLostReasonPolicy(db, signal);
  const id = choice.lostReasonId ?? null;
  const name = choice.lostReasonName ?? null;

  if (id === null && name === null) {
    if (!policy.required) return ok(null);
    return err(
      new AppError(
        ERROR_IDS.DEAL_LOST_REASON_MISSING,
        `A lost reason is required. Active lost reasons: ${activeNames(policy.options)}`,
        {},
      ),
    );
  }

  const byId = id === null ? undefined : policy.options.find((o) => o.id === id);
  const byName = name === null ? undefined : policy.options.find((o) => o.name === name);
  const match = byId ?? byName;
  const conflict = id !== null && name !== null && byId?.id !== byName?.id;
  const missing = (id !== null && byId === undefined) || (name !== null && byName === undefined);
  if (match === undefined || conflict || missing) {
    return err(
      new AppError(
        ERROR_IDS.DEAL_LOST_REASON_INVALID,
        `Lost reason does not exist or is archived. Active lost reasons: ${activeNames(policy.options)}`,
        { lostReasonId: id, lostReasonName: name },
      ),
    );
  }
  return ok(match);
}
