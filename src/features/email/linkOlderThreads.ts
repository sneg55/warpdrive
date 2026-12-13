import { sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import type { VisibleRecord } from "@/features/permissions/types";
import { isInternal } from "./linking";
import { mailboxVisibility } from "./mailboxVisibility";
import { normalizeAddress, participantAddressesMatch } from "./participantAddresses";
import { publishThreadsRelinked } from "./threadLinkEvents";

export interface LinkOlderThreadsArgs {
  personId: string;
  person: VisibleRecord;
  addresses: readonly string[];
}

export function addedAddresses(
  before: readonly { value: string }[],
  after: readonly { value: string }[],
): string[] {
  const had = new Set(before.map((e) => normalizeAddress(e.value)));
  return after.map((e) => normalizeAddress(e.value)).filter((a) => !had.has(a));
}

async function claimableAddresses(
  tx: Db,
  addresses: readonly string[],
  signal: AbortSignal,
): Promise<string[]> {
  const candidates = [...new Set(addresses.map(normalizeAddress))].filter(
    (a) => a.length > 0 && !isInternal(a),
  );
  if (candidates.length === 0) return [];
  const mailboxRows = await tx.execute(sql`
    SELECT lower(email_address::text) AS address FROM email_accounts
    WHERE lower(email_address::text) = ANY(${sql.param(candidates)}::text[])
  `);
  signal.throwIfAborted();
  const mailboxAddresses = new Set(
    (mailboxRows.rows as { address: string }[]).map((r) => r.address),
  );
  return candidates.filter((a) => !mailboxAddresses.has(a));
}

async function threadsMailboxesMaySee(
  tx: Db,
  rows: readonly { id: string; account_id: string }[],
  person: VisibleRecord,
  signal: AbortSignal,
): Promise<string[]> {
  const allowed = new Map<string, boolean>();
  for (const accountId of new Set(rows.map((r) => r.account_id))) {
    const visible = await mailboxVisibility(tx, accountId, signal);
    allowed.set(accountId, visible(person));
  }
  return rows.filter((r) => allowed.get(r.account_id) === true).map((r) => r.id);
}

export async function linkOlderThreadsToPerson(
  tx: Db,
  args: LinkOlderThreadsArgs,
  signal: AbortSignal,
): Promise<string[]> {
  signal.throwIfAborted();
  const addresses = await claimableAddresses(tx, args.addresses, signal);
  if (addresses.length === 0) return [];

  const found = await tx.execute(sql`
    SELECT DISTINCT t.id, t.account_id
    FROM email_messages m JOIN email_threads t ON t.id = m.thread_id
    WHERE t.person_id IS NULL AND ${participantAddressesMatch(addresses)}
  `);
  signal.throwIfAborted();
  const candidates = found.rows as { id: string; account_id: string }[];
  if (candidates.length === 0) return [];

  const ids = await threadsMailboxesMaySee(tx, candidates, args.person, signal);
  if (ids.length === 0) return [];

  const updated = await tx.execute(sql`
    UPDATE email_threads SET person_id = ${args.personId}, updated_at = now()
    WHERE id = ANY(${sql.param(ids)}::uuid[]) AND person_id IS NULL
    RETURNING id
  `);
  signal.throwIfAborted();
  const linked = (updated.rows as { id: string }[]).map((r) => r.id);
  await publishThreadsRelinked(tx, linked, signal);
  return linked;
}
