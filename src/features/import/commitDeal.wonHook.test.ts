import { eq } from "drizzle-orm";
import { beforeEach, expect, it, vi } from "vitest";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import type { ImportSource } from "@/constants/importSources";
import { deals, importRows } from "@/db/schema";
import { withTestDb } from "@/db/testing";
import { seedPipelineWithStages, seedUser } from "@/db/testing/factories";
import { withLoggedTestDb } from "@/db/testing/queryLog";
import type { DealHooks } from "@/types/extensionDealHooks";
import { err, ok } from "@/types/result";
import { commitRow } from "./commit";
import { adminActorFor, seedBatchWithRows, type TestDb } from "./pipedriveImport.testHelpers";

const hooks = vi.hoisted((): DealHooks => ({}));
vi.mock("@/extensions/server/dealHooks", () => ({ dealHooks: hooks }));

const sig = (): AbortSignal => new AbortController().signal;

beforeEach(() => {
  delete hooks.won;
  delete hooks.afterWon;
});

async function importDeal(db: TestDb, status: string, source: ImportSource = "pipedrive") {
  const importer = await seedUser(db);
  const owner = await seedUser(db);
  const p = await seedPipelineWithStages(db, ["Qualified"]);
  const { rowIds } = await seedBatchWithRows(db, importer.id, {
    source,
    target: "deal",
    rows: [
      {
        primary: {
          title: "Historic",
          value: 100,
          expectedCloseDate: null,
          pipeline: p.pipeline.name,
          stage: null,
          customFields: {},
          status,
          owner: owner.email,
        },
      },
    ],
  });
  const rowId = rowIds[0];
  if (rowId === undefined) throw new Error("no row");
  const outcome = await commitRow(db, adminActorFor(importer.id), rowId, "deal", "skip", sig());
  const [row] = await db.select().from(importRows).where(eq(importRows.id, rowId));
  return { outcome, row, importer, owner };
}

it("a deal imported as won runs the won hook with its final owner and the import origin", async () => {
  await withTestDb(async (db) => {
    const won = vi.fn<NonNullable<DealHooks["won"]>>(() => Promise.resolve(ok(undefined)));
    hooks.won = won;
    hooks.afterWon = vi.fn(() => Promise.resolve());
    const { importer, owner } = await importDeal(db, "won");
    expect(won.mock.calls.map((call) => call[1])).toMatchObject([
      {
        deal: { title: "Historic", status: "won", ownerId: owner.id },
        previousStatus: "open",
        actorId: importer.id,
        origin: "import",
      },
    ]);
    expect(hooks.afterWon).not.toHaveBeenCalled();
  });
});

it.each([
  ["lost", "pipedrive"],
  ["open", "pipedrive"],
  ["won", "csv"],
] as const)("a deal that lands unwon (%s from %s) runs no won hook", async (status, source) => {
  await withTestDb(async (db) => {
    hooks.won = vi.fn(() => Promise.resolve(ok(undefined)));
    const { outcome } = await importDeal(db, status, source);
    expect(outcome.ok && outcome.value.status).toBe("imported");
    expect(hooks.won).not.toHaveBeenCalled();
  });
});

it("a refusing won hook rejects the row and leaves no deal", async () => {
  await withTestDb(async (db) => {
    hooks.won = () =>
      Promise.resolve(err(new AppError(ERROR_IDS.DEAL_INPUT_INVALID, "refused by hook")));
    const { row } = await importDeal(db, "won");
    expect(row?.status).toBe("invalid");
    expect(await db.select().from(deals)).toEqual([]);
  });
});

it("a won import reads the deal back only when a won hook is installed", async () => {
  const readsBack = (query: string): boolean =>
    query.startsWith("select") && query.endsWith('from "deals" where "deals"."id" = $1');
  await withLoggedTestDb(async (db, _params, queries) => {
    await importDeal(db, "won");
    expect(queries.filter(readsBack)).toEqual([]);
    hooks.won = () => Promise.resolve(ok(undefined));
    await importDeal(db, "won");
    expect(queries.filter(readsBack)).not.toEqual([]);
  });
});
