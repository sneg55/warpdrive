import { sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { withTestDb } from "@/db/testing";
import { participantAddressesMatch } from "./participantAddresses";

describe("participant address lookup", () => {
  it("is served by the participant index rather than a scan of every message", async () => {
    await withTestDb(async (db) => {
      await db.transaction(async (tx) => {
        await tx.execute(sql`SET LOCAL enable_seqscan = off`);
        const plan = await tx.execute(
          sql`EXPLAIN SELECT m.id FROM email_messages m WHERE ${participantAddressesMatch(["jane@acme.test"])}`,
        );
        const text = (plan.rows as { "QUERY PLAN": string }[]).map((r) => r["QUERY PLAN"]);
        expect(text.join("\n")).toContain("email_messages_participants_idx");
      });
    });
  });

  it("collects from, to and cc addresses lowercased and trimmed", async () => {
    await withTestDb(async (db) => {
      const row = (
        await db.execute(sql`
          SELECT email_participant_addresses('Bob@X.test'::citext::text, '[" Jane@ACME.test "]'::jsonb, '["c@d.test", ""]'::jsonb) AS a
        `)
      ).rows[0] as { a: string[] };
      expect([...row.a].sort()).toEqual(["bob@x.test", "c@d.test", "jane@acme.test"]);
    });
  });
});
