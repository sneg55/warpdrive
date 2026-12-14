import { sql } from "drizzle-orm";
import { z } from "zod";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import {
  GMAIL_THREADS_URL,
  MILLISECONDS_PER_DAY,
  MILLISECONDS_PER_SECOND,
} from "@/constants/teamMailbox";
import type { Db } from "@/db/client";
import { err, ok, type Result } from "@/types/result";
import { applyMessageIds } from "./applyMessages";
import { recordBackfillFailure } from "./backfillFailure";
import type { GmailClient } from "./gmailClient";
import type { MailProvider } from "./provider/types";

const threadListSchema = z.object({
  threads: z.array(z.object({ id: z.string() })).default([]),
  nextPageToken: z.string().optional(),
});
export type BackfillThreadList = z.infer<typeof threadListSchema>;
export type ListBackfillThreads = (args: {
  q: string;
  pageToken?: string;
  signal: AbortSignal;
}) => Promise<Result<BackfillThreadList, AppError>>;

export function createBackfillThreadLister(token: string): ListBackfillThreads {
  return async ({ q, pageToken, signal }) => {
    signal.throwIfAborted();
    try {
      const params = new URLSearchParams({ q, labelIds: "INBOX", includeSpamTrash: "false" });
      if (pageToken !== undefined) params.set("pageToken", pageToken);
      const response = await fetch(`${GMAIL_THREADS_URL}?${params}`, {
        headers: { Authorization: `Bearer ${token}` },
        signal,
      });
      if (!response.ok)
        return err(
          new AppError(ERROR_IDS.GMAIL_API_EXHAUSTED, "history import request failed", {
            status: response.status,
          }),
        );
      const raw: unknown = await response.json();
      signal.throwIfAborted();
      const parsed = threadListSchema.safeParse(raw);
      return parsed.success
        ? ok(parsed.data)
        : err(new AppError(ERROR_IDS.GMAIL_API_EXHAUSTED, "invalid history import response", {}));
    } catch (cause) {
      signal.throwIfAborted();
      return err(
        new AppError(ERROR_IDS.GMAIL_API_EXHAUSTED, "history import request failed", {
          cause: String(cause),
        }),
      );
    }
  };
}

export async function backfillGmailPage(
  db: Db,
  args: {
    accountId: string;
    client: GmailClient;
    listThreads: ListBackfillThreads;
    sinceDays: number;
    provider: MailProvider;
    signal: AbortSignal;
  },
): Promise<Result<{ done: boolean }, AppError>> {
  const { accountId, client, listThreads, sinceDays, provider, signal } = args;
  const rows = await db.execute(
    sql`SELECT last_history_id, backfill_page_token FROM email_accounts WHERE id=${accountId}`,
  );
  signal.throwIfAborted();
  const account = rows.rows[0] as {
    last_history_id: string | null;
    backfill_page_token: string | null;
  };
  if (account.last_history_id === null) {
    const profile = await client.getProfile({ signal });
    if (!profile.ok) return recordBackfillFailure(db, accountId, profile, signal);
    await db.execute(
      sql`UPDATE email_accounts SET last_history_id=${profile.value.historyId}, backfill_started_at=COALESCE(backfill_started_at, now()) WHERE id=${accountId} AND last_history_id IS NULL`,
    );
    signal.throwIfAborted();
  }
  const started = (
    await db.execute(
      sql`UPDATE email_accounts SET backfill_status='running', backfill_error_id=NULL, backfill_started_at=COALESCE(backfill_started_at, now()) WHERE id=${accountId} RETURNING backfill_started_at`,
    )
  ).rows[0] as { backfill_started_at: string };
  signal.throwIfAborted();
  const startedAt = new Date(started.backfill_started_at);
  const cutoff = Math.floor(
    (startedAt.getTime() - sinceDays * MILLISECONDS_PER_DAY) / MILLISECONDS_PER_SECOND,
  );
  const page = await listThreads({
    q: `in:inbox -in:spam -in:trash after:${cutoff}`,
    pageToken: account.backfill_page_token ?? undefined,
    signal,
  });
  if (!page.ok) return recordBackfillFailure(db, accountId, page, signal);
  for (const thread of page.value.threads) {
    const fetched = await client.getThread({ id: thread.id, signal });
    if (!fetched.ok) return recordBackfillFailure(db, accountId, fetched, signal);
    if (!fetched.value.messages.some((message) => message.labelIds.includes("INBOX"))) continue;
    const ids = fetched.value.messages
      .filter(
        (message) => !message.labelIds.includes("SPAM") && !message.labelIds.includes("TRASH"),
      )
      .map((message) => message.id);
    const applied = await applyMessageIds(
      { db, accountId, provider, signal, importedAt: startedAt },
      ids,
    );
    if (!applied.ok) return recordBackfillFailure(db, accountId, applied, signal);
  }
  const done = page.value.nextPageToken === undefined;
  await db.execute(
    sql`UPDATE email_accounts SET backfill_page_token=${page.value.nextPageToken ?? null}, backfill_status=${done ? "done" : "running"}, backfill_error_id=NULL WHERE id=${accountId}`,
  );
  signal.throwIfAborted();
  return ok({ done });
}
