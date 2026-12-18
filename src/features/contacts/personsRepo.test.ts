import { eq } from "drizzle-orm";
import { expect, it } from "vitest";
import { labels as labelCatalog, personLabels, persons } from "@/db/schema";
import { withTestDb } from "@/db/testing";
import { seedUser } from "@/db/testing/factories";
import { createDef, setDefFlags } from "@/features/custom-fields/defsRepo";
import { type ContactActor, createPerson, getPerson } from "./personsRepo";

it("denies createPerson itself when the actor lacks contact.create", async () => {
  await withTestDb(async (db) => {
    const signal = new AbortController().signal;
    const me = await seedUser(db);
    const meActor: ContactActor = {
      id: me.id,
      type: "regular",
      isActive: true,
      groupIds: new Set(),
      flags: new Set(),
      primaryVisibilityGroupId: null,
    };

    const r = await createPerson(
      db,
      meActor,
      { name: "Denied Roe", emails: [], phones: [], orgId: null, customFields: {} },
      signal,
    );
    expect(r.ok).toBe(false);
    if (r.ok === false) expect(r.error.id).toBe("E_PERM_001");
    const rows = await db.select().from(persons).where(eq(persons.name, "Denied Roe"));
    expect(rows).toHaveLength(0);
  });
});

it("creates a person, derives owner+primary_email, and rejects bad custom fields", async () => {
  await withTestDb(async (db) => {
    const signal = new AbortController().signal;
    const me = await seedUser(db);
    const meActor: ContactActor = {
      id: me.id,
      type: "regular",
      isActive: true,
      groupIds: new Set(),
      flags: new Set(["contact.create"]),
      primaryVisibilityGroupId: null,
    };

    const defResult = await createDef(
      db,
      { targetEntity: "person", type: "text", name: "Seniority", isRequired: true },
      signal,
    );
    if (defResult.ok === false) throw new Error(`createDef failed: ${defResult.error.message}`);

    const bad = await createPerson(
      db,
      meActor,
      {
        name: "Jane Roe",
        emails: [{ label: "work", value: "Jane@Acme.com", primary: true }],
        phones: [],
        orgId: null,
        customFields: {},
      },
      signal,
    );
    expect(bad.ok).toBe(false);
    if (bad.ok === false) expect(bad.error.id).toBe("E_CF_003");

    const good = await createPerson(
      db,
      meActor,
      {
        name: "Jane Roe",
        emails: [{ label: "work", value: "Jane@Acme.com", primary: true }],
        phones: [],
        orgId: null,
        customFields: { seniority: "Director" },
      },
      signal,
    );
    expect(good.ok).toBe(true);
    if (good.ok === true) {
      expect(good.value.ownerId).toBe(me.id);
      expect(good.value.primaryEmail).toBe("jane@acme.com");
    }
  });
});

it("treats an Important person field as required during create", async () => {
  await withTestDb(async (db) => {
    const signal = new AbortController().signal;
    const me = await seedUser(db);
    const actor: ContactActor = {
      id: me.id,
      type: "regular",
      isActive: true,
      groupIds: new Set(),
      flags: new Set(["contact.create"]),
      primaryVisibilityGroupId: null,
    };
    const field = await createDef(
      db,
      { targetEntity: "person", type: "text", name: "Role" },
      signal,
    );
    if (field.ok === false) throw field.error;
    const flags = await setDefFlags(
      db,
      { id: field.value.id, isImportant: true, showInAddForm: false },
      signal,
    );
    if (flags.ok === false) throw flags.error;

    const missing = await createPerson(
      db,
      actor,
      { name: "Jane Roe", emails: [], phones: [], orgId: null, customFields: {} },
      signal,
    );
    expect(missing.ok).toBe(false);
    if (missing.ok === false) expect(missing.error.id).toBe("E_CF_003");

    const created = await createPerson(
      db,
      actor,
      {
        name: "Jane Roe",
        emails: [],
        phones: [],
        orgId: null,
        customFields: { role: "Buyer" },
      },
      signal,
    );
    expect(created.ok).toBe(true);
  });
});

it("returns a 404-shape from getPerson for a person the actor cannot see", async () => {
  await withTestDb(async (db) => {
    const signal = new AbortController().signal;

    const me = await seedUser(db);
    const meActor: ContactActor = {
      id: me.id,
      type: "regular",
      isActive: true,
      groupIds: new Set(),
      flags: new Set(["contact.create"]),
      primaryVisibilityGroupId: null,
    };

    const other = await seedUser(db);
    const otherActor: ContactActor = {
      id: other.id,
      type: "regular",
      isActive: true,
      groupIds: new Set(),
      flags: new Set(["contact.create"]),
      primaryVisibilityGroupId: null,
    };

    const hidden = await createPerson(
      db,
      otherActor,
      {
        name: "Secret",
        emails: [],
        phones: [],
        orgId: null,
        customFields: {},
      },
      signal,
    );
    if (hidden.ok === false) throw new Error(`setup failed: ${hidden.error.message}`);

    const got = await getPerson(db, meActor, hidden.value.id, signal);
    expect(got.ok).toBe(false);
    if (got.ok === false) expect(got.error.id).toBe("E_CONTACT_001");
  });
});

it("getPerson resolves the owner's name via the users join (Wave 4, Task 5)", async () => {
  await withTestDb(async (db) => {
    const signal = new AbortController().signal;
    const me = await seedUser(db, { name: "Ann Owner" });
    const meActor: ContactActor = {
      id: me.id,
      type: "regular",
      isActive: true,
      groupIds: new Set(),
      flags: new Set(["contact.create"]),
      primaryVisibilityGroupId: null,
    };

    const created = await createPerson(
      db,
      meActor,
      { name: "Jane Roe", emails: [], phones: [], orgId: null, customFields: {} },
      signal,
    );
    if (created.ok === false) throw new Error(`setup failed: ${created.error.message}`);

    const got = await getPerson(db, meActor, created.value.id, signal);
    expect(got.ok).toBe(true);
    if (got.ok === true) expect(got.value.ownerName).toBe("Ann Owner");
  });
});

it("returns a 404-shape from getPerson for a non-uuid id instead of throwing (bad param -> 404)", async () => {
  await withTestDb(async (db) => {
    const signal = new AbortController().signal;
    const me = await seedUser(db);
    const meActor: ContactActor = {
      id: me.id,
      type: "regular",
      isActive: true,
      groupIds: new Set(),
      flags: new Set(),
      primaryVisibilityGroupId: null,
    };
    const got = await getPerson(db, meActor, "not-a-uuid", signal);
    expect(got.ok).toBe(false);
    if (got.ok === false) expect(got.error.id).toBe("E_CONTACT_001");
  });
});

it("creates a person with labels in the column, the joins and the catalog", async () => {
  await withTestDb(async (db) => {
    const signal = new AbortController().signal;
    const me = await seedUser(db);
    const meActor: ContactActor = {
      id: me.id,
      type: "regular",
      isActive: true,
      groupIds: new Set(),
      flags: new Set(["contact.create"]),
      primaryVisibilityGroupId: null,
    };

    const r = await createPerson(
      db,
      meActor,
      {
        name: "Label Jane",
        emails: [],
        phones: [],
        orgId: null,
        customFields: {},
        labels: ["Hot", "priority"],
      },
      signal,
    );
    expect(r.ok).toBe(true);
    if (r.ok === true) {
      expect(r.value.labels).toEqual(["Hot", "priority"]);
      const joins = await db
        .select()
        .from(personLabels)
        .where(eq(personLabels.personId, r.value.id));
      expect(joins).toHaveLength(2);
      const catalog = await db.select().from(labelCatalog).where(eq(labelCatalog.target, "person"));
      const adopted = catalog.filter((l) => l.name === "priority");
      expect(adopted).toHaveLength(1);
      expect(adopted[0]?.color).toBe("gray");
      expect(catalog.filter((l) => l.name.toLowerCase() === "hot")).toHaveLength(1);
      expect(catalog.find((l) => l.name.toLowerCase() === "hot")?.color).toBe("red");
    }
  });
});
