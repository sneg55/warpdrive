import { sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { withTestDb } from "@/db/testing";
import { seedPipelineWithStages, seedUser } from "@/db/testing/factories";
import type { AuthUser } from "@/features/permissions/types";
import { getThread } from "./router";
import { seedAccount } from "./send.visibility.test-helpers";

const SIG = (): AbortSignal => AbortSignal.timeout(8000);

function actorOf(id: string): AuthUser {
  return { id, type: "regular", isActive: true, groupIds: new Set() };
}

type TestDb = Parameters<Parameters<typeof withTestDb>[0]>[0];

async function linkedThread(
  db: TestDb,
  a: {
    accountId: string;
    recordOwnerId: string;
    pipelineId: string;
    stageId: string;
    dealLevel: "all" | "owner";
    personLevel: "all" | "owner";
  },
): Promise<string> {
  const idOf = async (query: ReturnType<typeof sql>) =>
    ((await db.execute(query)).rows[0] as { id: string }).id;
  const personId = await idOf(sql`
    INSERT INTO persons (name, owner_id, visibility_level)
    VALUES ('Ada Client', ${a.recordOwnerId}, ${a.personLevel}) RETURNING id
  `);
  const dealId = await idOf(sql`
    INSERT INTO deals (title, owner_id, visibility_level, pipeline_id, stage_id)
    VALUES ('Acme Renewal', ${a.recordOwnerId}, ${a.dealLevel}, ${a.pipelineId}, ${a.stageId}) RETURNING id
  `);
  return idOf(sql`
    INSERT INTO email_threads (provider_thread_id, account_id, person_id, deal_id)
    VALUES (gen_random_uuid()::text, ${a.accountId}, ${personId}, ${dealId}) RETURNING id
  `);
}

describe("getThread linked-record labels", () => {
  it("returns the linked person's name and deal's title", async () => {
    await withTestDb(async (db) => {
      const owner = await seedUser(db, { email: "o@gunsnation.com" });
      const acctId = (
        await db.execute(
          sql`INSERT INTO email_accounts (user_id, email_address) VALUES (${owner.id}, 'o@gunsnation.com') RETURNING id`,
        )
      ).rows[0] as { id: string };
      const person = (
        await db.execute(
          sql`INSERT INTO persons (name, primary_email, owner_id, visibility_level) VALUES ('Ada Client', 'ada@acme.com', ${owner.id}, 'all') RETURNING id`,
        )
      ).rows[0] as { id: string };
      const pipe = await seedPipelineWithStages(db, ["Lead"]);
      const deal = (
        await db.execute(
          sql`INSERT INTO deals (title, owner_id, visibility_level, pipeline_id, stage_id)
              VALUES ('Acme Renewal', ${owner.id}, 'all', ${pipe.pipeline.id}, ${pipe.stages[0]?.id}) RETURNING id`,
        )
      ).rows[0] as { id: string };
      const thr = (
        await db.execute(sql`
          INSERT INTO email_threads (provider_thread_id, account_id, person_id, deal_id)
          VALUES ('t1', ${acctId.id}, ${person.id}, ${deal.id}) RETURNING id
        `)
      ).rows[0] as { id: string };
      await db.execute(sql`
        INSERT INTO email_messages (thread_id, account_id, provider_message_id, direction, from_email, body_html, sent_at)
        VALUES (${thr.id}, ${acctId.id}, 'm1', 'inbound', 'ada@acme.com', '<p>hi</p>', now())
      `);

      const out = await getThread(
        db,
        { actor: actorOf(owner.id), threadId: thr.id, allowRemote: false },
        SIG(),
      );
      expect(out.ok).toBe(true);
      if (out.ok) {
        expect(out.value.personName).toBe("Ada Client");
        expect(out.value.dealTitle).toBe("Acme Renewal");
      }
    });
  });

  it("withholds the name of a linked record the reader cannot see, and keeps the other", async () => {
    await withTestDb(async (db) => {
      const mailboxOwner = await seedUser(db, { email: "o@gunsnation.com" });
      const recordOwner = await seedUser(db, { email: "r@gunsnation.com" });
      const accountId = await seedAccount(db, mailboxOwner.id, "o@gunsnation.com", SIG());
      const pipe = await seedPipelineWithStages(db, ["Lead"]);
      const read = async (dealLevel: "all" | "owner", personLevel: "all" | "owner") => {
        const threadId = await linkedThread(db, {
          accountId,
          recordOwnerId: recordOwner.id,
          pipelineId: pipe.pipeline.id,
          stageId: pipe.stages[0]?.id ?? "",
          dealLevel,
          personLevel,
        });
        const out = await getThread(
          db,
          { actor: actorOf(mailboxOwner.id), threadId, allowRemote: false },
          SIG(),
        );
        if (!out.ok) throw out.error;
        const { personName, dealTitle } = out.value;
        return { personName, dealTitle };
      };

      expect(await read("owner", "all")).toEqual({ personName: "Ada Client", dealTitle: null });
      expect(await read("all", "owner")).toEqual({ personName: null, dealTitle: "Acme Renewal" });
    });
  });

  it("returns null labels for an unlinked thread", async () => {
    await withTestDb(async (db) => {
      const owner = await seedUser(db, { email: "o@gunsnation.com" });
      const acctId = (
        await db.execute(
          sql`INSERT INTO email_accounts (user_id, email_address) VALUES (${owner.id}, 'o@gunsnation.com') RETURNING id`,
        )
      ).rows[0] as { id: string };
      const thr = (
        await db.execute(
          sql`INSERT INTO email_threads (provider_thread_id, account_id) VALUES ('t1', ${acctId.id}) RETURNING id`,
        )
      ).rows[0] as { id: string };
      await db.execute(sql`
        INSERT INTO email_messages (thread_id, account_id, provider_message_id, direction, from_email, body_html, sent_at)
        VALUES (${thr.id}, ${acctId.id}, 'm1', 'inbound', 'ada@acme.com', '<p>hi</p>', now())
      `);

      const out = await getThread(
        db,
        { actor: actorOf(owner.id), threadId: thr.id, allowRemote: false },
        SIG(),
      );
      expect(out.ok).toBe(true);
      if (out.ok) {
        expect(out.value.personName).toBeNull();
        expect(out.value.dealTitle).toBeNull();
      }
    });
  });
});
