import { type SQL, sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { leads, organizations, persons } from "@/db/schema";
import { settings } from "@/db/schema/system";
import { withTestDb } from "@/db/testing";
import { seedPipelineWithStages, seedUser } from "@/db/testing/factories";
import type { ContactFilterDefinition } from "@/features/contacts/contactFilterConfig";
import { listPeople } from "@/features/contacts/listPeople";
import { listOrgs } from "@/features/contacts/orgsRepo";
import type { ContactActor } from "@/features/contacts/personsRepo";
import { listDeals } from "@/features/deals/dealRepo";
import { listLeads } from "@/features/leads/leadRepo";
import { visSession } from "../filterAst.test-helpers";
import type { FilterDefinition } from "../schemas";
import { findBuiltinFilter } from "./index";

type TestDb = Parameters<Parameters<typeof withTestDb>[0]>[0];
const sig = () => new AbortController().signal;

function builtin<D>(id: string): D {
  const f = findBuiltinFilter(id);
  if (f === undefined) throw new Error(`missing built-in ${id}`);
  return f.definition as D;
}

function actorFor(id: string): ContactActor {
  return {
    id,
    type: "regular",
    isActive: true,
    groupIds: new Set(),
    flags: new Set(),
    primaryVisibilityGroupId: null,
  };
}

async function seedSettings(db: TestDb): Promise<void> {
  await db.insert(settings).values({
    id: true,
    baseCurrency: "USD",
    defaultVisibilityLevels: { deal: "all", person: "all", organization: "all" },
  });
}

interface DealSeed {
  title: string;
  ownerId: string;
  status?: "open" | "won";
  next?: SQL;
  last?: SQL;
  closeDate?: SQL;
  won?: SQL;
  entered?: SQL;
}

const dayAt = (offset: number): SQL =>
  sql`(date_trunc('day', now() at time zone 'UTC') + interval '12 hours' + ${sql.raw(`interval '${offset} days'`)}) at time zone 'UTC'`;
const SECOND_OF_MONTH = sql`date_trunc('month', now() at time zone 'UTC')::date + 1`;
const THIRTY_DAYS_AGO = sql`now() - interval '30 days'`;

async function insertDeal(
  db: TestDb,
  pipelineId: string,
  stageId: string,
  r: DealSeed,
): Promise<void> {
  await db.execute(sql`
    INSERT INTO deals (title, status, pipeline_id, stage_id, owner_id, visibility_level,
      next_activity_at, last_activity_at, won_time, expected_close_date, stage_entered_at)
    VALUES (${r.title}, ${r.status ?? "open"}, ${pipelineId}, ${stageId}, ${r.ownerId}, 'all',
      ${r.next ?? null}, ${r.last ?? null}, ${r.won ?? null}, ${r.closeDate ?? null},
      ${r.entered ?? sql`now()`})
  `);
}

describe("deal built-ins against real Postgres", () => {
  async function seed(db: TestDb) {
    await seedSettings(db);
    const a = await seedUser(db);
    const b = await seedUser(db);
    const p = await seedPipelineWithStages(db, ["A"]);
    const stageId = p.stages[0]!.id;
    await db.execute(sql`UPDATE stages SET rotting_days = 14 WHERE id = ${stageId}`);
    const rows: DealSeed[] = [
      { title: "a-plain", ownerId: a.id },
      { title: "a-overdue", ownerId: a.id, next: dayAt(-3) },
      { title: "a-today", ownerId: a.id, next: dayAt(0) },
      { title: "a-future", ownerId: a.id, next: dayAt(5) },
      { title: "a-rotting", ownerId: a.id, entered: THIRTY_DAYS_AGO },
      { title: "a-closing", ownerId: a.id, closeDate: SECOND_OF_MONTH },
      { title: "a-won", ownerId: a.id, status: "won", won: sql`now()` },
      { title: "a-won-old", ownerId: a.id, status: "won", won: dayAt(-60), last: dayAt(-60) },
      { title: "b-open", ownerId: b.id, next: dayAt(-3) },
      { title: "b-quiet", ownerId: b.id, last: dayAt(-60) },
      { title: "b-recent", ownerId: b.id, last: dayAt(-2) },
      { title: "b-won", ownerId: b.id, status: "won", won: sql`now()` },
    ];
    for (const r of rows) await insertDeal(db, p.pipeline.id, stageId, r);
    return { a, b };
  }

  async function titles(db: TestDb, viewer: string, id: string): Promise<string[]> {
    const res = await listDeals(
      db,
      visSession(viewer),
      { offset: 0, limit: 100, filter: builtin<FilterDefinition>(id), timeZone: "UTC" },
      sig(),
    );
    return res.rows.map((r) => r.title).sort();
  }

  it("returns the expected deals for each built-in, for the viewer only", async () => {
    await withTestDb(async (db) => {
      const { a, b } = await seed(db);
      expect(await titles(db, a.id, "builtin:deal:my-open")).toEqual(
        ["a-closing", "a-future", "a-overdue", "a-plain", "a-rotting", "a-today"].sort(),
      );
      expect(await titles(db, b.id, "builtin:deal:my-open")).toEqual(
        ["b-open", "b-quiet", "b-recent"].sort(),
      );
      expect(await titles(db, a.id, "builtin:deal:my-no-next-activity")).toEqual(
        ["a-closing", "a-plain", "a-rotting"].sort(),
      );
      expect(await titles(db, a.id, "builtin:deal:my-overdue-activity")).toEqual(["a-overdue"]);
      expect(await titles(db, a.id, "builtin:deal:my-next-activity-today")).toEqual(["a-today"]);
      expect(await titles(db, a.id, "builtin:deal:my-rotting")).toEqual(["a-rotting"]);
      expect(await titles(db, a.id, "builtin:deal:my-closing-this-month")).toEqual(["a-closing"]);
      expect(await titles(db, a.id, "builtin:deal:gone-quiet")).toEqual(["b-quiet"]);
      expect(await titles(db, a.id, "builtin:deal:won-this-month")).toEqual(["a-won", "b-won"]);
    });
  });

  it("keeps gone-quiet to open deals in the archived list", async () => {
    await withTestDb(async (db) => {
      const { a } = await seed(db);
      await db.execute(
        sql`UPDATE deals SET archived_at = now() WHERE title IN ('a-won-old', 'b-quiet')`,
      );
      const res = await listDeals(
        db,
        visSession(a.id),
        {
          offset: 0,
          limit: 100,
          archived: true,
          filter: builtin<FilterDefinition>("builtin:deal:gone-quiet"),
          timeZone: "UTC",
        },
        sig(),
      );
      expect(res.rows.map((r) => r.title)).toEqual(["b-quiet"]);
    });
  });
});

describe("contact and lead built-ins against real Postgres", () => {
  it("people: my-people scopes to the viewer and no-email finds blank and null emails", async () => {
    await withTestDb(async (db) => {
      await seedSettings(db);
      const a = await seedUser(db);
      const b = await seedUser(db);
      const base = { emails: [], phones: [], visibilityLevel: "all" as const, customFields: {} };
      await db.insert(persons).values([
        { ...base, name: "A with", ownerId: a.id, primaryEmail: "a@x.com" },
        { ...base, name: "A null", ownerId: a.id, primaryEmail: null },
        { ...base, name: "B blank", ownerId: b.id, primaryEmail: "" },
      ]);
      const run = async (viewer: string, id: string) => {
        const res = await listPeople(
          db,
          actorFor(viewer),
          { offset: 0, limit: 50, filter: builtin<ContactFilterDefinition>(id) },
          sig(),
        );
        return res.rows.map((r) => r.name).sort();
      };
      expect(await run(a.id, "builtin:person:my-people")).toEqual(["A null", "A with"]);
      expect(await run(a.id, "builtin:person:no-email")).toEqual(["A null", "B blank"]);
    });
  });

  it("organizations: my-organizations scopes to the viewer", async () => {
    await withTestDb(async (db) => {
      await seedSettings(db);
      const a = await seedUser(db);
      const b = await seedUser(db);
      await db.insert(organizations).values([
        { name: "Mine", ownerId: a.id, visibilityLevel: "all", customFields: {} },
        { name: "Theirs", ownerId: b.id, visibilityLevel: "all", customFields: {} },
      ]);
      const res = await listOrgs(
        db,
        actorFor(a.id),
        {
          offset: 0,
          limit: 50,
          filter: builtin<ContactFilterDefinition>("builtin:organization:my-organizations"),
        },
        sig(),
      );
      expect(res.rows.map((r) => r.name)).toEqual(["Mine"]);
    });
  });

  it("leads: my-leads scopes to the viewer", async () => {
    await withTestDb(async (db) => {
      await seedSettings(db);
      const a = await seedUser(db);
      const b = await seedUser(db);
      await db.insert(leads).values([
        { title: "Mine", ownerId: a.id, visibilityLevel: "all" },
        { title: "Theirs", ownerId: b.id, visibilityLevel: "all" },
      ]);
      const res = await listLeads(
        db,
        visSession(a.id),
        { filters: { condition: builtin("builtin:lead:my-leads") } },
        sig(),
      );
      expect(res.rows.map((r) => r.title)).toEqual(["Mine"]);
    });
  });
});
