import { sql } from "drizzle-orm";
import { wsChannel } from "@/constants/wsChannels";
import { publishEvent } from "@/server/notify";
import type { DbOrTx } from "@/server/realtime/channelVersions";

export async function publishThreadsRelinked(
  db: DbOrTx,
  threadIds: readonly string[],
  signal: AbortSignal,
): Promise<void> {
  if (threadIds.length === 0) return;
  signal.throwIfAborted();
  const rows = await db.execute(sql`
    SELECT t.id AS thread_id, t.account_id, COALESCE(a.user_id, am.user_id) AS user_id
    FROM email_threads t
    JOIN email_accounts a ON a.id = t.account_id
    LEFT JOIN email_account_members am ON am.account_id = a.id AND a.kind = 'team'
    WHERE t.id = ANY(${sql.param([...threadIds])}::uuid[])
      AND COALESCE(a.user_id, am.user_id) IS NOT NULL
  `);
  signal.throwIfAborted();
  for (const row of rows.rows as { thread_id: string; account_id: string; user_id: string }[]) {
    await publishEvent(
      db,
      {
        v: 1,
        channel: wsChannel.user(row.user_id),
        ts: new Date().toISOString(),
        actorId: null,
        type: "email_thread_updated",
        data: { threadId: row.thread_id, accountId: row.account_id },
      },
      signal,
    );
  }
}
