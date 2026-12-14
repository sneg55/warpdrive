import { describe, expect, it } from "vitest";
import { withTestDb } from "@/db/testing";
import { seedUser } from "@/db/testing/factories";
import { createPerson, updatePerson } from "@/features/contacts/personsRepo";
import {
  contactActor,
  personWithEmails,
  SIG,
  seedBarePerson,
  seedMailbox,
  seedThread,
  threadPersonId,
} from "./linkOlderThreads.test-helpers";

describe("linking older threads when a person gains an address", () => {
  it("links every unlinked thread with the new person's address on create", async () => {
    await withTestDb(async (db) => {
      const me = await seedUser(db, { email: "me@example.com" });
      const acct = await seedMailbox(db, me.id, "me@example.com");
      const inbound = await seedThread(db, {
        accountId: acct,
        providerThreadId: "g-in",
        from: "jane@acme.test",
        to: ["me@example.com"],
      });
      const outbound = await seedThread(db, {
        accountId: acct,
        providerThreadId: "g-out",
        from: "me@example.com",
        to: ["jane@acme.test"],
      });

      const created = await createPerson(
        db,
        contactActor(me.id),
        personWithEmails("Jane", ["jane@acme.test"]),
        SIG(),
      );
      if (!created.ok) throw created.error;

      expect(await threadPersonId(db, inbound)).toBe(created.value.id);
      expect(await threadPersonId(db, outbound)).toBe(created.value.id);
    });
  });

  it("links older threads when an address is added to an existing person", async () => {
    await withTestDb(async (db) => {
      const me = await seedUser(db, { email: "me@example.com" });
      const acct = await seedMailbox(db, me.id, "me@example.com");
      const personId = await seedBarePerson(db, me.id, "owner");
      const thread = await seedThread(db, {
        accountId: acct,
        providerThreadId: "g-cc",
        from: "someone@else.test",
        cc: ["jane@acme.test"],
      });

      const updated = await updatePerson(
        db,
        contactActor(me.id),
        { id: personId, emails: [{ label: "work", value: "jane@acme.test", primary: true }] },
        SIG(),
      );
      if (!updated.ok) throw updated.error;

      expect(await threadPersonId(db, thread)).toBe(personId);
    });
  });

  it("matches the address regardless of case in from, to and cc", async () => {
    await withTestDb(async (db) => {
      const me = await seedUser(db, { email: "me@example.com" });
      const acct = await seedMailbox(db, me.id, "me@example.com");
      const viaTo = await seedThread(db, {
        accountId: acct,
        providerThreadId: "g-to",
        from: "me@example.com",
        to: ["Jane.Roe@ACME.test"],
      });
      const viaCc = await seedThread(db, {
        accountId: acct,
        providerThreadId: "g-cc",
        from: "me@example.com",
        cc: [" JANE.ROE@acme.TEST "],
      });

      const created = await createPerson(
        db,
        contactActor(me.id),
        personWithEmails("Jane", ["jane.roe@acme.test"]),
        SIG(),
      );
      if (!created.ok) throw created.error;

      expect(await threadPersonId(db, viaTo)).toBe(created.value.id);
      expect(await threadPersonId(db, viaCc)).toBe(created.value.id);
    });
  });

  it("leaves a thread already linked to another person untouched", async () => {
    await withTestDb(async (db) => {
      const me = await seedUser(db, { email: "me@example.com" });
      const acct = await seedMailbox(db, me.id, "me@example.com");
      const other = await seedBarePerson(db, me.id, "owner");
      const thread = await seedThread(db, {
        accountId: acct,
        providerThreadId: "g-taken",
        from: "jane@acme.test",
        personId: other,
      });

      const created = await createPerson(
        db,
        contactActor(me.id),
        personWithEmails("Jane", ["jane@acme.test"]),
        SIG(),
      );
      if (!created.ok) throw created.error;

      expect(await threadPersonId(db, thread)).toBe(other);
    });
  });

  it("leaves a thread with no matching participant untouched", async () => {
    await withTestDb(async (db) => {
      const me = await seedUser(db, { email: "me@example.com" });
      const acct = await seedMailbox(db, me.id, "me@example.com");
      const thread = await seedThread(db, {
        accountId: acct,
        providerThreadId: "g-other",
        from: "bob@acme.test",
        to: ["me@example.com"],
        cc: ["jane@acme.test.org"],
      });

      const created = await createPerson(
        db,
        contactActor(me.id),
        personWithEmails("Jane", ["jane@acme.test"]),
        SIG(),
      );
      if (!created.ok) throw created.error;

      expect(await threadPersonId(db, thread)).toBeNull();
    });
  });
});
