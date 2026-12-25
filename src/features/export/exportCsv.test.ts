import { sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { EXPORT_ENTITIES, type ExportEntity } from "@/constants/exportEntities";
import * as schema from "@/db/schema";
import { withTestDb } from "@/db/testing";
import { parseCsv } from "@/features/import/csvParse";
import type { PermSetUser } from "@/features/permissions/effective";
import {
  actorOf,
  addActivity,
  addDeal,
  addLead,
  addNote,
  addOrg,
  addPerson,
  seedWorld,
  type TestDb,
} from "@/features/search/search.test-helpers";
import { exportCsvStream } from "./exportCsv";

const signal = new AbortController().signal;

async function csvOf(
  db: TestDb,
  actor: PermSetUser,
  entity: ExportEntity,
  pageSize?: number,
): Promise<string> {
  return new Response(await exportCsvStream(db, actor, entity, signal, pageSize)).text();
}

async function rowsOf(
  db: TestDb,
  actor: PermSetUser,
  entity: ExportEntity,
): Promise<Record<string, string>[]> {
  return parseCsv(await csvOf(db, actor, entity)).rows;
}

async function column(
  db: TestDb,
  actor: PermSetUser,
  entity: ExportEntity,
  header: string,
): Promise<string[]> {
  return (await rowsOf(db, actor, entity)).map((r) => r[header] ?? "").sort();
}

describe("exportCsvStream visibility", () => {
  it("leaves out records the exporting user cannot see and soft-deleted ones", async () => {
    await withTestDb(async (db) => {
      const w = await seedWorld(db);
      const hidden = { ownerId: w.bob.id, visibility: "owner" as const };
      const add = {
        organizations: addOrg,
        people: addPerson,
        leads: addLead,
        deals: addDeal,
      };
      const tables = {
        organizations: schema.organizations,
        people: schema.persons,
        leads: schema.leads,
        deals: schema.deals,
      };
      const alice = actorOf(w.alice.id);
      const admin = actorOf(w.bob.id, "admin");
      for (const entity of ["organizations", "people", "leads", "deals"] as const) {
        await add[entity](db, w, "shown");
        await add[entity](db, w, "hidden", hidden);
        const gone = await add[entity](db, w, "gone");
        await db.execute(sql`UPDATE ${tables[entity]} SET deleted_at = now() WHERE id = ${gone}`);
        const header = entity === "organizations" || entity === "people" ? "Name" : "Title";
        expect(await column(db, alice, entity, header)).toEqual(["shown"]);
        expect(await column(db, admin, entity, header)).toEqual(["hidden", "shown"]);
      }
    });
  });

  it("exports nothing for an inactive user", async () => {
    await withTestDb(async (db) => {
      const w = await seedWorld(db);
      const org = await addOrg(db, w, "Acme");
      await addPerson(db, w, "Ann");
      await addLead(db, w, "Lead");
      await addDeal(db, w, "Deal");
      await addNote(db, w, "organization", org, "Note");
      await addActivity(db, w, "Call", { orgId: org });
      const actor = { ...actorOf(w.alice.id, "admin"), isActive: false };
      for (const entity of EXPORT_ENTITIES) {
        expect(await rowsOf(db, actor, entity)).toEqual([]);
      }
    });
  });

  it("leaves out deals whose pipeline the user cannot see or that is archived", async () => {
    await withTestDb(async (db) => {
      const w = await seedWorld(db);
      await addDeal(db, w, "Deal");
      const alice = actorOf(w.alice.id);
      expect(await column(db, alice, "deals", "Title")).toEqual(["Deal"]);
      const [group] = await db
        .insert(schema.visibilityGroups)
        .values({ name: "Private" })
        .returning();
      await db.update(schema.pipelines).set({ visibilityGroupId: group?.id ?? null });
      expect(await column(db, alice, "deals", "Title")).toEqual([]);
      await db.update(schema.pipelines).set({ visibilityGroupId: null, isArchived: true });
      expect(await column(db, alice, "deals", "Title")).toEqual([]);
    });
  });

  it("blanks links to records the user cannot see", async () => {
    await withTestDb(async (db) => {
      const w = await seedWorld(db);
      const org = await addOrg(db, w, "Secret org", { ownerId: w.bob.id, visibility: "owner" });
      await addPerson(db, w, "Ann", { orgId: org });
      const [mine] = await rowsOf(db, actorOf(w.alice.id), "people");
      expect(mine).toMatchObject({ "Organization ID": "", "Organization name": "" });
      const [theirs] = await rowsOf(db, actorOf(w.bob.id), "people");
      expect(theirs).toMatchObject({ "Organization ID": org, "Organization name": "Secret org" });
    });
  });

  it("exports notes and activities only through a visible parent", async () => {
    await withTestDb(async (db) => {
      const w = await seedWorld(db);
      const hidden = { ownerId: w.bob.id, visibility: "owner" as const };
      const shownDeal = await addDeal(db, w, "Shown");
      const parents = {
        deal: [shownDeal, await addDeal(db, w, "Hidden", hidden)],
        lead: [await addLead(db, w, "Shown"), await addLead(db, w, "Hidden", hidden)],
        person: [await addPerson(db, w, "Shown"), await addPerson(db, w, "Hidden", hidden)],
        organization: [await addOrg(db, w, "Shown"), await addOrg(db, w, "Hidden", hidden)],
      };
      for (const kind of ["deal", "lead", "person", "organization"] as const) {
        const [shownId = "", hiddenId = ""] = parents[kind];
        await addNote(db, w, kind, shownId, `${kind} shown`);
        await addNote(db, w, kind, shownId, `${kind} deleted`, { deleted: true });
        await addNote(db, w, kind, hiddenId, `${kind} hidden`);
      }
      await addActivity(db, w, "shown", { dealId: shownDeal, assigneeId: w.bob.id });
      await addActivity(db, w, "deleted", { dealId: shownDeal, deleted: true });
      await addActivity(db, w, "hidden", { dealId: parents.deal[1], assigneeId: w.bob.id });
      await addActivity(db, w, "private to bob", { assigneeId: w.bob.id });

      const alice = actorOf(w.alice.id);
      expect(await column(db, alice, "notes", "Note")).toEqual([
        "deal shown",
        "lead shown",
        "organization shown",
        "person shown",
      ]);
      expect(await column(db, alice, "activities", "Subject")).toEqual(["shown"]);
    });
  });
});

describe("exportCsvStream content", () => {
  it("neutralizes formulas in values and in custom field names", async () => {
    await withTestDb(async (db) => {
      const w = await seedWorld(db);
      await db.insert(schema.customFieldDefs).values({
        targetEntity: "organization",
        type: "text",
        name: "=EVIL()",
        key: "evil",
      });
      await addOrg(db, w, '=HYPERLINK("http://x")', { customFields: { evil: "@SUM(A1)" } });
      const csv = await csvOf(db, actorOf(w.alice.id), "organizations");
      expect(csv).toContain(`"'=HYPERLINK(""http://x"")"`);
      expect(csv).toContain("'=EVIL()");
      expect(csv).toContain("'@SUM(A1)");
    });
  });

  it("writes custom fields as plain values with option and visible reference names", async () => {
    await withTestDb(async (db) => {
      const w = await seedWorld(db);
      const secret = await addOrg(db, w, "Secret", { ownerId: w.bob.id, visibility: "owner" });
      const def = { targetEntity: "deal" as const };
      await db.insert(schema.customFieldDefs).values([
        { ...def, type: "monetary", name: "Budget", key: "budget" },
        {
          ...def,
          type: "single_option",
          name: "Tier",
          key: "tier",
          options: [{ id: "o1", label: "Gold" }],
        },
        { ...def, type: "org", name: "Partner", key: "partner" },
        { ...def, type: "text", name: "Empty", key: "empty" },
        { ...def, type: "text", name: "Old", key: "old", archivedAt: new Date() },
      ]);
      await addDeal(db, w, "Deal", {
        customFields: { budget: 1234.5, tier: "o1", partner: secret, old: "x" },
      });
      const [row] = await rowsOf(db, actorOf(w.alice.id), "deals");
      expect(row).toMatchObject({ Budget: "1234.5", Tier: "Gold", Empty: "" });
      expect(row?.Partner).not.toContain("Secret");
      expect(row?.Partner).not.toContain(secret);
      expect(row).not.toHaveProperty("Old");
    });
  });

  it("gives a custom field its own column when its name is taken", async () => {
    await withTestDb(async (db) => {
      const w = await seedWorld(db);
      await db
        .insert(schema.customFieldDefs)
        .values({ targetEntity: "deal", type: "text", name: "Status", key: "status" });
      await addDeal(db, w, "Deal", { customFields: { status: "On hold" } });
      const [row] = await rowsOf(db, actorOf(w.alice.id), "deals");
      expect(row).toMatchObject({ Status: "open", "Status (custom field)": "On hold" });
    });
  });

  it("keeps every email and phone, grouping unknown labels under Other", async () => {
    await withTestDb(async (db) => {
      const w = await seedWorld(db);
      await db.insert(schema.persons).values({
        name: "Ann",
        ownerId: w.alice.id,
        visibilityLevel: "all",
        primaryEmail: "a@x.test",
        emails: [
          { label: "work", value: "a@x.test", primary: true },
          { label: "Work", value: "b@x.test" },
          { label: "assistant", value: "c@x.test" },
        ],
        phones: [{ label: "mobile", value: "555 0100" }],
      });
      const [row] = await rowsOf(db, actorOf(w.alice.id), "people");
      expect(row).toMatchObject({
        "Primary email": "a@x.test",
        "Email: Work": "a@x.test, b@x.test",
        "Email: Other": "c@x.test",
        "Phone: Mobile": "555 0100",
      });
    });
  });

  it("writes timestamps in UTC and marks archived records", async () => {
    await withTestDb(async (db) => {
      const w = await seedWorld(db);
      const id = await addLead(db, w, "Lead", { archived: true });
      await db.execute(
        sql`UPDATE leads SET archived_at = '2026-03-04T05:06:07+02:00' WHERE id = ${id}`,
      );
      expect(await column(db, actorOf(w.alice.id), "leads", "Archived")).toEqual([
        "2026-03-04T03:06:07Z",
      ]);
    });
  });

  it("quotes every kind of line break inside a value", async () => {
    await withTestDb(async (db) => {
      const w = await seedWorld(db);
      const org = await addOrg(db, w, "Acme");
      for (const br of ["\n", "\r\n", "\r"]) await addNote(db, w, "organization", org, `a${br}b`);
      const csv = await csvOf(db, actorOf(w.alice.id), "notes");
      for (const br of ["\n", "\r\n", "\r"]) expect(csv).toContain(`"a${br}b"`);
    });
  });

  it("writes only the header row when there is nothing to export", async () => {
    await withTestDb(async (db) => {
      const w = await seedWorld(db);
      const csv = await csvOf(db, actorOf(w.alice.id), "notes");
      expect(csv.trim().split("\n")).toHaveLength(1);
      expect(csv.startsWith("ID,")).toBe(true);
    });
  });
});

describe("exportCsvStream paging", () => {
  it("returns every row once across pages", async () => {
    await withTestDb(async (db) => {
      const w = await seedWorld(db);
      const names = Array.from({ length: 7 }, (_, i) => `Org ${i}`);
      for (const name of names) await addOrg(db, w, name);
      for (const pageSize of [1, 3, 7, 50]) {
        const csv = await csvOf(db, actorOf(w.alice.id), "organizations", pageSize);
        const lines = csv.trim().split("\n");
        expect(lines).toHaveLength(8);
        for (const name of names) expect(csv.split(name)).toHaveLength(2);
      }
    });
  });

  it("stops with an error when the request is aborted", async () => {
    await withTestDb(async (db) => {
      const w = await seedWorld(db);
      for (let i = 0; i < 5; i += 1) await addOrg(db, w, `Org ${i}`);
      const aborter = new AbortController();
      const stream = await exportCsvStream(
        db,
        actorOf(w.alice.id),
        "organizations",
        aborter.signal,
        1,
      );
      const reader = stream.getReader();
      await reader.read();
      aborter.abort();
      const drain = async () => {
        while (!(await reader.read()).done);
      };
      await expect(drain()).rejects.toThrow();
    });
  });
});
