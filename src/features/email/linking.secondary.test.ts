import { sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { persons } from "@/db/schema";
import { withTestDb } from "@/db/testing";
import { seedUser } from "@/db/testing/factories";
import type { AuthUser } from "@/features/permissions/types";
import { resolveLink } from "./linking";
import { personEmailAddressesMatch } from "./personAddresses";

type Db = Parameters<Parameters<typeof withTestDb>[0]>[0];

const SIG = (): AbortSignal => AbortSignal.timeout(15_000);

function ownerAuth(id: string): AuthUser {
  return { id, type: "regular", isActive: true, groupIds: new Set<string>() };
}

async function seedPerson(db: Db, ownerId: string, addresses: string[]): Promise<string> {
  const emails = addresses.map((value, i) => ({ label: "work", value, primary: i === 0 }));
  const [row] = await db
    .insert(persons)
    .values({
      name: "P",
      primaryEmail: addresses[0]?.toLowerCase() ?? null,
      emails,
      ownerId,
      visibilityLevel: "all",
    })
    .returning({ id: persons.id });
  if (row === undefined) throw new Error("person seed failed");
  return row.id;
}

function inbound(owner: AuthUser, fromEmail: string): Parameters<typeof resolveLink>[1] {
  return { owner, participants: [fromEmail, "me@example.com"], fromEmail };
}

describe("resolveLink matches a sender by a secondary address", () => {
  it("links a person whose secondary address sent the mail", async () => {
    await withTestDb(async (db) => {
      const me = await seedUser(db);
      const personId = await seedPerson(db, me.id, ["main@acme.test", "alt@acme.test"]);

      const outcome = await resolveLink(db, inbound(ownerAuth(me.id), "alt@acme.test"), SIG());

      expect(outcome).toMatchObject({ kind: "linked", personId });
    });
  });

  it("matches the secondary address regardless of case", async () => {
    await withTestDb(async (db) => {
      const me = await seedUser(db);
      const personId = await seedPerson(db, me.id, ["main@acme.test", " Alt.Person@ACME.test "]);

      const outcome = await resolveLink(
        db,
        inbound(ownerAuth(me.id), "alt.person@Acme.TEST"),
        SIG(),
      );

      expect(outcome).toMatchObject({ kind: "linked", personId });
    });
  });

  it("prefers a primary match on one person over a secondary match on another", async () => {
    await withTestDb(async (db) => {
      const me = await seedUser(db);
      const primaryOwner = await seedPerson(db, me.id, ["shared@acme.test"]);
      await seedPerson(db, me.id, ["other@acme.test", "shared@acme.test"]);

      const outcome = await resolveLink(db, inbound(ownerAuth(me.id), "shared@acme.test"), SIG());

      expect(outcome).toMatchObject({ kind: "linked", personId: primaryOwner });
    });
  });

  it("reports two visible people sharing a secondary address as ambiguous", async () => {
    await withTestDb(async (db) => {
      const me = await seedUser(db);
      const first = await seedPerson(db, me.id, ["one@acme.test", "team@acme.test"]);
      const second = await seedPerson(db, me.id, ["two@acme.test", "team@acme.test"]);

      const outcome = await resolveLink(db, inbound(ownerAuth(me.id), "team@acme.test"), SIG());

      expect(outcome.kind).toBe("ambiguous_contact");
      if (outcome.kind === "ambiguous_contact") {
        expect([...outcome.personIds].sort()).toEqual([first, second].sort());
      }
    });
  });

  it("finds secondary matches through the person address index rather than a scan", async () => {
    await withTestDb(async (db) => {
      await db.transaction(async (tx) => {
        await tx.execute(sql`SET LOCAL enable_seqscan = off`);
        const plan = await tx.execute(
          sql`EXPLAIN SELECT id FROM persons WHERE ${personEmailAddressesMatch("alt@acme.test")}`,
        );
        const text = (plan.rows as { "QUERY PLAN": string }[]).map((r) => r["QUERY PLAN"]);
        expect(text.join("\n")).toContain("person_email_addresses_idx");
      });
    });
  });
});
