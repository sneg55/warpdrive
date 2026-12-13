import { sql } from "drizzle-orm";
import { expect, it } from "vitest";
import { withTestDb } from "@/db/testing";
import { seedUser } from "@/db/testing/factories";
import { createPerson } from "@/features/contacts/personsRepo";
import {
  contactActor,
  personWithEmails,
  SIG,
  seedMailbox,
  seedTeamMailbox,
  seedThread,
  type TestDb,
} from "./linkOlderThreads.test-helpers";

async function userChannelVersion(db: TestDb, userId: string): Promise<number> {
  const row = (
    await db.execute(
      sql`SELECT version::int AS v FROM channel_versions WHERE channel = ${`user:${userId}`}`,
    )
  ).rows[0] as { v: number } | undefined;
  return row?.v ?? 0;
}

it("tells each mailbox user that a thread changed so an open inbox drops its Unlinked badge", async () => {
  await withTestDb(async (db) => {
    const me = await seedUser(db, { email: "me@example.com" });
    const teammate = await seedUser(db, { email: "mate@example.com", isAdmin: true });
    const bystander = await seedUser(db, { email: "by@example.com" });
    const mine = await seedMailbox(db, me.id, "me@example.com");
    const team = await seedTeamMailbox(db, "team@outside.test", teammate.id);
    await seedMailbox(db, bystander.id, "by@example.com");
    await seedThread(db, { accountId: mine, providerThreadId: "g-1", from: "jane@acme.test" });
    await seedThread(db, { accountId: team, providerThreadId: "g-2", from: "jane@acme.test" });

    const created = await createPerson(
      db,
      contactActor(me.id),
      personWithEmails("Jane", ["jane@acme.test"]),
      SIG(),
    );
    if (!created.ok) throw created.error;

    expect(await userChannelVersion(db, me.id)).toBeGreaterThan(0);
    expect(await userChannelVersion(db, teammate.id)).toBeGreaterThan(0);
    expect(await userChannelVersion(db, bystander.id)).toBe(0);
  });
});
