import { sql } from "drizzle-orm";
import type { withTestDb } from "@/db/testing";
import type { ContactActor } from "@/features/contacts/personsRepo";
import type { PersonCreateInput } from "@/features/contacts/schemas";

export type TestDb = Parameters<Parameters<typeof withTestDb>[0]>[0];

export const SIG = (): AbortSignal => AbortSignal.timeout(15_000);

export function contactActor(id: string): ContactActor {
  return {
    id,
    type: "regular",
    isActive: true,
    groupIds: new Set(),
    flags: new Set(["contact.create", "contact.edit_own"] as const),
    primaryVisibilityGroupId: null,
  };
}

export function personWithEmails(name: string, emails: string[]): PersonCreateInput {
  return {
    name,
    emails: emails.map((value, i) => ({ label: "work", value, primary: i === 0 })),
    phones: [],
    orgId: null,
    customFields: {},
  };
}

export async function seedMailbox(db: TestDb, ownerId: string, address: string): Promise<string> {
  const row = (
    await db.execute(
      sql`INSERT INTO email_accounts (user_id, email_address) VALUES (${ownerId}, ${address}) RETURNING id`,
    )
  ).rows[0] as { id: string };
  return row.id;
}

export async function seedTeamMailbox(
  db: TestDb,
  address: string,
  memberId: string,
): Promise<string> {
  const row = (
    await db.execute(
      sql`INSERT INTO email_accounts (kind, email_address) VALUES ('team', ${address}) RETURNING id`,
    )
  ).rows[0] as { id: string };
  await db.execute(
    sql`INSERT INTO email_account_members (account_id, user_id) VALUES (${row.id}, ${memberId})`,
  );
  return row.id;
}

export interface SeedThreadArgs {
  accountId: string;
  providerThreadId: string;
  from: string;
  to?: string[];
  cc?: string[];
  personId?: string | null;
}

export async function seedThread(db: TestDb, args: SeedThreadArgs): Promise<string> {
  const thread = (
    await db.execute(sql`
      INSERT INTO email_threads (provider_thread_id, account_id, person_id, visibility)
      VALUES (${args.providerThreadId}, ${args.accountId}, ${args.personId ?? null}, 'shared')
      RETURNING id
    `)
  ).rows[0] as { id: string };
  await db.execute(sql`
    INSERT INTO email_messages (thread_id, account_id, provider_message_id, direction, from_email, to_emails, cc_emails)
    VALUES (${thread.id}, ${args.accountId}, ${`${args.providerThreadId}-m1`}, 'inbound', ${args.from},
      ${JSON.stringify(args.to ?? [])}::jsonb, ${JSON.stringify(args.cc ?? [])}::jsonb)
  `);
  return thread.id;
}

export async function seedBarePerson(
  db: TestDb,
  ownerId: string,
  visibilityLevel: "owner" | "all",
): Promise<string> {
  const row = (
    await db.execute(sql`
      INSERT INTO persons (name, owner_id, visibility_level)
      VALUES ('Bare Person', ${ownerId}, ${visibilityLevel}) RETURNING id
    `)
  ).rows[0] as { id: string };
  return row.id;
}

export async function threadPersonId(db: TestDb, threadId: string): Promise<string | null> {
  const row = (await db.execute(sql`SELECT person_id FROM email_threads WHERE id=${threadId}`))
    .rows[0] as { person_id: string | null };
  return row.person_id;
}
