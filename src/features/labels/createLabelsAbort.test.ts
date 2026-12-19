import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { expect, it } from "vitest";
import * as schema from "@/db/schema";
import { persons } from "@/db/schema";
import { seedUser } from "@/db/testing/factories";
import { type ContactActor, createPerson } from "@/features/contacts/personsRepo";
import { makeTestDb } from "@/test/db";

async function createPersonAbortingOn(
  queryPrefix: string,
  name: string,
  labels: string[],
): Promise<{ outcome: unknown; aborted: boolean; persisted: number }> {
  const h = await makeTestDb();
  try {
    const controller = new AbortController();
    const abortingDb = drizzle(h.pool, {
      schema,
      logger: {
        logQuery: (query) => {
          if (query.startsWith(queryPrefix)) controller.abort();
        },
      },
    });
    const me = await seedUser(h.db);
    const actor: ContactActor = {
      id: me.id,
      type: "regular",
      isActive: true,
      groupIds: new Set(),
      flags: new Set(["contact.create"]),
      primaryVisibilityGroupId: null,
    };
    const outcome = await createPerson(
      abortingDb,
      actor,
      { name, emails: [], phones: [], orgId: null, customFields: {}, labels },
      controller.signal,
    ).then(
      (r) => r,
      (e: unknown) => e,
    );
    const rows = await h.db.select().from(persons).where(eq(persons.name, name));
    return { outcome, aborted: controller.signal.aborted, persisted: rows.length };
  } finally {
    await h.close();
  }
}

it("rolls back a labelled person create when the request aborts while its label joins are written", async () => {
  const r = await createPersonAbortingOn('insert into "person_labels"', "Aborted Jane", ["Hot"]);
  expect(r.aborted).toBe(true);
  expect(r.outcome).toMatchObject({ name: "AbortError" });
  expect(r.persisted).toBe(0);
});

it("rolls back an unlabelled person create when the request aborts during its insert", async () => {
  const r = await createPersonAbortingOn('insert into "persons"', "Aborted Sam", []);
  expect(r.aborted).toBe(true);
  expect(r.outcome).toMatchObject({ name: "AbortError" });
  expect(r.persisted).toBe(0);
});
