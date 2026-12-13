import { sql } from "drizzle-orm";
import { expect, it } from "vitest";
import { withTestDb } from "@/db/testing";
import { seedUser } from "@/db/testing/factories";
import {
  SIG,
  seedBarePerson,
  seedMailbox,
  seedThread,
  threadPersonId,
} from "@/features/email/linkOlderThreads.test-helpers";
import { mergePersons } from "./merge";
import { adminActor } from "./mergeTestActors";

it("links unlinked threads by the addresses a survivor gains in a merge", async () => {
  await withTestDb(async (db) => {
    const me = await seedUser(db, { email: "me@example.com" });
    const acct = await seedMailbox(db, me.id, "me@example.com");
    const survivor = await seedBarePerson(db, me.id, "all");
    const merged = await seedBarePerson(db, me.id, "all");
    await db.execute(sql`
      UPDATE persons SET primary_email = 'jane@acme.test',
        emails = '[{"label":"work","value":"jane@acme.test","primary":true}]'::jsonb
      WHERE id = ${merged}
    `);
    const thread = await seedThread(db, {
      accountId: acct,
      providerThreadId: "g-merge",
      from: "jane@acme.test",
    });

    const r = await mergePersons(
      db,
      adminActor(me.id),
      { survivorId: survivor, mergedId: merged, fieldChoices: {} },
      SIG(),
    );
    if (!r.ok) throw r.error;

    expect(await threadPersonId(db, thread)).toBe(survivor);
  });
});
