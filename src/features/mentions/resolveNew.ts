import { and, eq } from "drizzle-orm";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import type { MentionSource } from "@/constants/mentions";
import type { Db } from "@/db/client";
import { mentions } from "@/db/schema";
import { err, ok, type Result } from "@/types/result";
import { parseMentions } from "./parse";
import { resolveAndStoreMentions } from "./resolve";

async function existingMentionedUserIds(
  db: Db,
  source: MentionSource,
  sourceId: string,
  signal: AbortSignal,
): Promise<Result<string[], AppError>> {
  try {
    signal.throwIfAborted();
    const rows = await db
      .selectDistinct({ mentionedUserId: mentions.mentionedUserId })
      .from(mentions)
      .where(and(eq(mentions.source, source), eq(mentions.sourceId, sourceId)));
    return ok(rows.map((row) => row.mentionedUserId));
  } catch (e) {
    if (e instanceof Error && e.name === "AbortError") throw e;
    const msg = e instanceof Error ? e.message : String(e);
    return err(
      new AppError(ERROR_IDS.NOTIF_PRODUCE_FAILED, `existingMentionedUserIds failed: ${msg}`),
    );
  }
}

export async function resolveNewMentions(
  db: Db,
  args: Omit<Parameters<typeof resolveAndStoreMentions>[1], "excludeUserIds">,
): Promise<Result<{ created: number }, AppError>> {
  if (parseMentions(args.body).length === 0) return ok({ created: 0 });
  const existing = await existingMentionedUserIds(db, args.source, args.sourceId, args.signal);
  if (!existing.ok) return existing;
  return resolveAndStoreMentions(db, { ...args, excludeUserIds: existing.value });
}
