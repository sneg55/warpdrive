import { sql } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";
import { ERROR_IDS } from "@/constants/errorIds";
import { settings } from "@/db/schema/system";
import { withTestDb } from "@/db/testing";
import { seedPipelineWithStages, seedUser } from "@/db/testing/factories";
import { createDeal, updateDeal } from "@/features/deals/dealActions";
import { dealVisibilityClause } from "@/features/deals/visibility";
import { filterToSql } from "./filterAst";
import {
  adminPermSession,
  createSession,
  regularVisSession,
  visSession,
} from "./filterAst.test-helpers";

describe("filterToSql: functional", () => {
  it("filters deals by status eq 'open'", async () => {
    await withTestDb(async (db) => {
      await db.insert(settings).values({
        id: true,
        baseCurrency: "USD",
        defaultVisibilityLevels: { deal: "all", person: "all", organization: "all" },
      });
      const u = await seedUser(db);
      const p = await seedPipelineWithStages(db, ["A"]);
      const open = await createDeal(
        db,
        createSession(u.id),
        { title: "open", pipelineId: p.pipeline.id, stageId: p.stages[0]!.id },
        new AbortController().signal,
      );
      const won = await createDeal(
        db,
        createSession(u.id),
        { title: "won", pipelineId: p.pipeline.id, stageId: p.stages[0]!.id },
        new AbortController().signal,
      );
      if (open.ok === false || won.ok === false) throw new Error("setup");
      await updateDeal(
        db,
        adminPermSession(u.id),
        {
          dealId: won.value.id,
          expectedUpdatedAt: won.value.updatedAt.toISOString(),
          status: "won",
        },
        new AbortController().signal,
      );
      const frag = filterToSql({ conditions: [{ field: "status", op: "eq", value: "open" }] });
      const res = await db.execute(sql`
        SELECT d.title FROM deals d JOIN pipelines p ON p.id = d.pipeline_id
        WHERE ${dealVisibilityClause(visSession(u.id))} AND ${frag}
      `);
      const titles = (res as unknown as { rows: Array<{ title: string }> }).rows.map(
        (r) => r.title,
      );
      expect(titles).toEqual(["open"]);
    });
  });

  it("filters deals by value gt threshold (narrows only)", async () => {
    await withTestDb(async (db) => {
      await db.insert(settings).values({
        id: true,
        baseCurrency: "USD",
        defaultVisibilityLevels: { deal: "all", person: "all", organization: "all" },
      });
      const u = await seedUser(db);
      const p = await seedPipelineWithStages(db, ["A"]);
      const small = await createDeal(
        db,
        createSession(u.id),
        { title: "small", pipelineId: p.pipeline.id, stageId: p.stages[0]!.id, value: 100 },
        new AbortController().signal,
      );
      const big = await createDeal(
        db,
        createSession(u.id),
        { title: "big", pipelineId: p.pipeline.id, stageId: p.stages[0]!.id, value: 5000 },
        new AbortController().signal,
      );
      if (small.ok === false || big.ok === false) throw new Error("setup");
      const frag = filterToSql({ conditions: [{ field: "value", op: "gt", value: 1000 }] });
      const res = await db.execute(sql`
        SELECT d.title FROM deals d JOIN pipelines p ON p.id = d.pipeline_id
        WHERE ${dealVisibilityClause(visSession(u.id))} AND ${frag}
      `);
      const titles = (res as unknown as { rows: Array<{ title: string }> }).rows.map(
        (r) => r.title,
      );
      expect(titles).toEqual(["big"]);
    });
  });

  it("SECURITY: filter with empty conditions never widens visibility", async () => {
    await withTestDb(async (db) => {
      await db.insert(settings).values({
        id: true,
        baseCurrency: "USD",
        defaultVisibilityLevels: { deal: "owner", person: "all", organization: "all" },
      });
      const owner = await seedUser(db);
      const other = await seedUser(db);
      const p = await seedPipelineWithStages(db, ["A"]);
      const d = await createDeal(
        db,
        createSession(owner.id),
        { title: "private", pipelineId: p.pipeline.id, stageId: p.stages[0]!.id },
        new AbortController().signal,
      );
      if (d.ok === false) throw new Error("setup");
      const frag = filterToSql({ conditions: [] });
      const res = await db.execute(sql`
        SELECT d.title FROM deals d JOIN pipelines p ON p.id = d.pipeline_id
        WHERE ${dealVisibilityClause(regularVisSession(other.id))} AND ${frag}
      `);
      const rows = (res as unknown as { rows: Array<{ title: string }> }).rows;
      expect(rows).toHaveLength(0);
    });
  });

  it("SECURITY: injection payload in value is bound as a parameter, not executed", async () => {
    await withTestDb(async (db) => {
      await db.insert(settings).values({
        id: true,
        baseCurrency: "USD",
        defaultVisibilityLevels: { deal: "all", person: "all", organization: "all" },
      });
      const u = await seedUser(db);
      const p = await seedPipelineWithStages(db, ["A"]);
      const d = await createDeal(
        db,
        createSession(u.id),
        { title: "innocent", pipelineId: p.pipeline.id, stageId: p.stages[0]!.id },
        new AbortController().signal,
      );
      if (d.ok === false) throw new Error("setup");

      const frag = filterToSql({
        conditions: [{ field: "value", op: "eq", value: "'; DROP TABLE deals; --" }],
      });
      await expect(
        db.execute(sql`
          SELECT d.title FROM deals d JOIN pipelines p ON p.id = d.pipeline_id
          WHERE ${dealVisibilityClause(visSession(u.id))} AND ${frag}
        `),
      ).rejects.toThrow();

      const count = await db.execute(sql`SELECT COUNT(*) AS n FROM deals`);
      const n = Number((count as unknown as { rows: Array<{ n: string }> }).rows[0]?.n ?? 0);
      expect(n).toBeGreaterThan(0);
    });
  });

  it("rotting flag never keeps a closed deal, however long it sat in its last stage", async () => {
    await withTestDb(async (db) => {
      await db.insert(settings).values({
        id: true,
        baseCurrency: "USD",
        defaultVisibilityLevels: { deal: "all", person: "all", organization: "all" },
      });
      const u = await seedUser(db);
      const p = await seedPipelineWithStages(db, ["A"]);
      const stageId = p.stages[0]!.id;
      await db.execute(sql`UPDATE stages SET rotting_days = 14 WHERE id = ${stageId}`);
      for (const title of ["rotting", "closed"]) {
        const r = await createDeal(
          db,
          createSession(u.id),
          { title, pipelineId: p.pipeline.id, stageId },
          new AbortController().signal,
        );
        if (r.ok === false) throw new Error("setup");
        await db.execute(
          sql`UPDATE deals SET stage_entered_at = now() - interval '30 days' WHERE id = ${r.value.id}`,
        );
        if (title === "closed") {
          await db.execute(sql`UPDATE deals SET status = 'won' WHERE id = ${r.value.id}`);
        }
      }

      const frag = filterToSql({ conditions: [], rotting: true });
      const res = await db.execute(sql`
        SELECT d.title FROM deals d
        JOIN pipelines p ON p.id = d.pipeline_id
        LEFT JOIN stages s ON s.id = d.stage_id
        WHERE ${dealVisibilityClause(visSession(u.id))} AND ${frag}
      `);
      const titles = (res as unknown as { rows: Array<{ title: string }> }).rows.map(
        (r) => r.title,
      );
      expect(titles).toEqual(["rotting"]);
    });
  });

  it("rotting flag ignores a deal with a recent done activity and keeps one with none", async () => {
    await withTestDb(async (db) => {
      await db.insert(settings).values({
        id: true,
        baseCurrency: "USD",
        defaultVisibilityLevels: { deal: "all", person: "all", organization: "all" },
      });
      const u = await seedUser(db);
      const p = await seedPipelineWithStages(db, ["A"]);
      const stageId = p.stages[0]!.id;
      await db.execute(sql`UPDATE stages SET rotting_days = 14 WHERE id = ${stageId}`);
      const lastActivity: Record<string, string | null> = {
        active: "2 days",
        stale: "20 days",
        silent: null,
      };
      for (const [title, ago] of Object.entries(lastActivity)) {
        const r = await createDeal(
          db,
          createSession(u.id),
          { title, pipelineId: p.pipeline.id, stageId },
          new AbortController().signal,
        );
        if (r.ok === false) throw new Error("setup");
        await db.execute(
          sql`UPDATE deals SET stage_entered_at = now() - interval '30 days',
            last_activity_at = ${ago === null ? null : sql`now() - ${ago}::interval`}
            WHERE id = ${r.value.id}`,
        );
      }

      const frag = filterToSql({ conditions: [], rotting: true });
      const res = await db.execute(sql`
        SELECT d.title FROM deals d
        JOIN pipelines p ON p.id = d.pipeline_id
        LEFT JOIN stages s ON s.id = d.stage_id
        WHERE ${dealVisibilityClause(visSession(u.id))} AND ${frag}
        ORDER BY d.title
      `);
      const titles = (res as unknown as { rows: Array<{ title: string }> }).rows.map(
        (r) => r.title,
      );
      expect(titles).toEqual(["silent", "stale"]);
    });
  });

  it("rotting flag keeps only deals past their stage's rotting_days threshold", async () => {
    await withTestDb(async (db) => {
      await db.insert(settings).values({
        id: true,
        baseCurrency: "USD",
        defaultVisibilityLevels: { deal: "all", person: "all", organization: "all" },
      });
      const u = await seedUser(db);
      const p = await seedPipelineWithStages(db, ["A"]);
      const stageId = p.stages[0]!.id;
      await db.execute(sql`UPDATE stages SET rotting_days = 14 WHERE id = ${stageId}`);
      const rotting = await createDeal(
        db,
        createSession(u.id),
        { title: "rotting", pipelineId: p.pipeline.id, stageId },
        new AbortController().signal,
      );
      const fresh = await createDeal(
        db,
        createSession(u.id),
        { title: "fresh", pipelineId: p.pipeline.id, stageId },
        new AbortController().signal,
      );
      if (rotting.ok === false || fresh.ok === false) throw new Error("setup");
      await db.execute(
        sql`UPDATE deals SET stage_entered_at = now() - interval '30 days' WHERE id = ${rotting.value.id}`,
      );

      const frag = filterToSql({ conditions: [], rotting: true });
      const res = await db.execute(sql`
        SELECT d.title FROM deals d
        JOIN pipelines p ON p.id = d.pipeline_id
        LEFT JOIN stages s ON s.id = d.stage_id
        WHERE ${dealVisibilityClause(visSession(u.id))} AND ${frag}
      `);
      const titles = (res as unknown as { rows: Array<{ title: string }> }).rows.map(
        (r) => r.title,
      );
      expect(titles).toEqual(["rotting"]);
    });
  });

  it("SECURITY: rejects an unknown field", () => {
    expect(() =>
      // @ts-expect-error intentional bad input for security test
      filterToSql({ conditions: [{ field: "secret", op: "eq", value: "x" }] }),
    ).toThrow();
  });

  it("SECURITY: rejects an unknown operator as an invalid filter, not a missing deal", () => {
    expect(() =>
      // @ts-expect-error intentional bad input for security test
      filterToSql({ conditions: [{ field: "status", op: "INJECT", value: "open" }] }),
    ).toThrow(expect.objectContaining({ id: ERROR_IDS.DEAL_FILTER_INVALID }));
  });

  it("SECURITY: a labels value stays a bound parameter in the emitted SQL", () => {
    const dialect = new PgDialect();
    const eq = dialect.sqlToQuery(
      filterToSql({ conditions: [{ field: "labels", op: "eq", value: "Hot" }] }),
    );
    expect(eq.sql).toBe(
      `EXISTS (SELECT 1 FROM unnest(d.labels) AS t(v) WHERE lower(t.v) = lower($1))`,
    );
    expect(eq.params).toEqual(["Hot"]);

    const neq = dialect.sqlToQuery(
      filterToSql({ conditions: [{ field: "labels", op: "neq", value: "Hot" }] }),
    );
    expect(neq.sql).toBe(
      `NOT EXISTS (SELECT 1 FROM unnest(d.labels) AS t(v) WHERE lower(t.v) = lower($1))`,
    );
    expect(neq.params).toEqual(["Hot"]);
  });

  it("SECURITY: rejects a non-containment op on the labels array field", () => {
    expect(() =>
      filterToSql({ conditions: [{ field: "labels", op: "gt", value: "hot" }] }),
    ).toThrow(expect.objectContaining({ id: ERROR_IDS.DEAL_FILTER_INVALID }));
    expect(() =>
      filterToSql({ conditions: [{ field: "labels", op: "contains", value: "hot" }] }),
    ).toThrow(expect.objectContaining({ id: ERROR_IDS.DEAL_FILTER_INVALID }));
  });
});

describe("filterToSql: title + contains", () => {
  async function seedTitles(db: Parameters<Parameters<typeof withTestDb>[0]>[0], titles: string[]) {
    await db.insert(settings).values({
      id: true,
      baseCurrency: "USD",
      defaultVisibilityLevels: { deal: "all", person: "all", organization: "all" },
    });
    const u = await seedUser(db);
    const p = await seedPipelineWithStages(db, ["A"]);
    for (const t of titles) {
      const r = await createDeal(
        db,
        createSession(u.id),
        { title: t, pipelineId: p.pipeline.id, stageId: p.stages[0]!.id },
        new AbortController().signal,
      );
      if (r.ok === false) throw new Error("seed deal failed");
    }
    return u;
  }

  it("title contains matches case-insensitively (ILIKE)", async () => {
    await withTestDb(async (db) => {
      const u = await seedTitles(db, ["Acme renewal", "Globex", "acme expansion"]);
      const frag = filterToSql({ conditions: [{ field: "title", op: "contains", value: "acme" }] });
      const res = await db.execute(sql`
        SELECT d.title FROM deals d JOIN pipelines p ON p.id = d.pipeline_id
        WHERE ${dealVisibilityClause(visSession(u.id))} AND ${frag}
      `);
      const titles = (res as unknown as { rows: Array<{ title: string }> }).rows
        .map((r) => r.title)
        .sort();
      expect(titles).toEqual(["Acme renewal", "acme expansion"]);
    });
  });

  it("SECURITY: an injection payload in a contains value is a bound literal, not SQL", async () => {
    await withTestDb(async (db) => {
      const u = await seedTitles(db, ["safe deal"]);
      const frag = filterToSql({
        conditions: [{ field: "title", op: "contains", value: "'); DROP TABLE deals; --" }],
      });
      const res = await db.execute(sql`
        SELECT d.title FROM deals d JOIN pipelines p ON p.id = d.pipeline_id
        WHERE ${dealVisibilityClause(visSession(u.id))} AND ${frag}
      `);
      expect((res as unknown as { rows: unknown[] }).rows).toHaveLength(0);
      const still = await db.execute(sql`SELECT count(*)::int AS n FROM deals`);
      expect((still as unknown as { rows: Array<{ n: number }> }).rows[0]?.n).toBe(1);
    });
  });
});
