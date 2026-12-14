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
  seedTeamMailbox,
  seedThread,
  threadPersonId,
} from "./linkOlderThreads.test-helpers";

const JANE = [{ label: "work", value: "jane@acme.test", primary: true }];

describe("which older threads a person's new address may claim", () => {
  it("links a colleague's thread when that mailbox's owner can see the person", async () => {
    await withTestDb(async (db) => {
      const me = await seedUser(db, { email: "me@example.com" });
      const colleague = await seedUser(db, { email: "col@example.com" });
      const theirs = await seedMailbox(db, colleague.id, "col@example.com");
      const personId = await seedBarePerson(db, me.id, "all");
      const thread = await seedThread(db, {
        accountId: theirs,
        providerThreadId: "g-col",
        from: "jane@acme.test",
      });

      const r = await updatePerson(db, contactActor(me.id), { id: personId, emails: JANE }, SIG());
      if (!r.ok) throw r.error;

      expect(await threadPersonId(db, thread)).toBe(personId);
    });
  });

  it("skips a colleague's thread when that mailbox's owner cannot see the person", async () => {
    await withTestDb(async (db) => {
      const me = await seedUser(db, { email: "me@example.com" });
      const colleague = await seedUser(db, { email: "col@example.com" });
      const theirs = await seedMailbox(db, colleague.id, "col@example.com");
      const personId = await seedBarePerson(db, me.id, "owner");
      const thread = await seedThread(db, {
        accountId: theirs,
        providerThreadId: "g-col",
        from: "jane@acme.test",
      });

      const r = await updatePerson(db, contactActor(me.id), { id: personId, emails: JANE }, SIG());
      if (!r.ok) throw r.error;

      expect(await threadPersonId(db, thread)).toBeNull();
    });
  });

  it("never claims threads by a workspace or connected-mailbox address", async () => {
    await withTestDb(async (db) => {
      const me = await seedUser(db, { email: "me@example.com" });
      const acct = await seedMailbox(db, me.id, "me@example.com");
      const sharedBox = await seedTeamMailbox(db, "team@outside.test", me.id);
      const ownThread = await seedThread(db, {
        accountId: acct,
        providerThreadId: "g-own",
        from: "me@example.com",
        to: ["bob@acme.test"],
      });
      const boxThread = await seedThread(db, {
        accountId: sharedBox,
        providerThreadId: "g-box",
        from: "team@outside.test",
        to: ["bob@acme.test"],
      });

      const created = await createPerson(
        db,
        contactActor(me.id),
        personWithEmails("Not a customer", ["me@example.com", "Team@Outside.test"]),
        SIG(),
      );
      if (!created.ok) throw created.error;

      expect(await threadPersonId(db, ownThread)).toBeNull();
      expect(await threadPersonId(db, boxThread)).toBeNull();
    });
  });

  it("re-saving an address it already had does not re-link a thread unlinked by hand", async () => {
    await withTestDb(async (db) => {
      const me = await seedUser(db, { email: "me@example.com" });
      const acct = await seedMailbox(db, me.id, "me@example.com");
      const created = await createPerson(
        db,
        contactActor(me.id),
        personWithEmails("Jane", ["jane@acme.test"]),
        SIG(),
      );
      if (!created.ok) throw created.error;
      const unlinked = await seedThread(db, {
        accountId: acct,
        providerThreadId: "g-unlinked",
        from: "jane@acme.test",
      });

      const relabel = await updatePerson(
        db,
        contactActor(me.id),
        {
          id: created.value.id,
          emails: [{ label: "home", value: "JANE@acme.test", primary: true }],
        },
        SIG(),
      );
      if (!relabel.ok) throw relabel.error;

      expect(await threadPersonId(db, unlinked)).toBeNull();
    });
  });
});
