import { describe, expect, test } from "vitest";
import { withTestDb } from "@/db/testing";
import { patchDeal, postDeals } from "./dealsApi";
import {
  apiSend,
  errorId,
  ORDER_KEY,
  SIG,
  seedBoard,
  seedCaller,
  seedDeal,
  seedOrderField,
} from "./dealsApi.test-helpers";
import { postLeads } from "./leadsApi";
import { postNotes } from "./notesApi";
import { postPersons } from "./personsApi";

type Db = Parameters<Parameters<typeof withTestDb>[0]>[0];

const NUL_TEXT = "a\u0000b";
const LARGEST_VALUE = 999_999_999_999.99;
const TOO_LARGE_VALUE = 1_000_000_000_000;

async function setup(db: Db) {
  const { userId, token } = await seedCaller(db);
  const { pipelineId, first: stageId } = await seedBoard(db);
  await seedOrderField(db);
  const deal = await seedDeal(db, { pipelineId, stageId, ownerId: userId });
  const person = await postPersons(db, apiSend(token, "POST", { name: "Jane" }), SIG());
  const { id: personId } = (await person.json()) as { id: string };
  return {
    deal: (body: object) =>
      postDeals(db, apiSend(token, "POST", { title: "A", pipelineId, stageId, ...body }), SIG()),
    dealPatch: (body: object) => patchDeal(db, apiSend(token, "PATCH", body), SIG(), deal.id),
    lead: (body: object) =>
      postLeads(db, apiSend(token, "POST", { title: "A", personId, ...body }), SIG()),
    note: (body: object) =>
      postNotes(db, apiSend(token, "POST", { dealId: deal.id, ...body }), SIG()),
    person: (body: object) => postPersons(db, apiSend(token, "POST", body), SIG()),
  };
}

describe("API bodies the database cannot store", () => {
  test("a NUL character in any text answers 400 E_API_013", async () => {
    await withTestDb(async (db) => {
      const send = await setup(db);
      const responses = [
        await send.deal({ title: NUL_TEXT }),
        await send.dealPatch({ customFields: { [ORDER_KEY]: NUL_TEXT } }),
        await send.lead({ title: NUL_TEXT }),
        await send.note({ body: NUL_TEXT }),
        await send.person({ name: NUL_TEXT }),
      ];
      for (const res of responses) {
        expect(res.status).toBe(400);
        expect(await errorId(res)).toBe("E_API_013");
      }
    });
  });

  test("a value over the column limit answers 400, and the largest one is stored", async () => {
    await withTestDb(async (db) => {
      const send = await setup(db);
      const refused = [
        [await send.deal({ value: TOO_LARGE_VALUE }), "E_DEAL_022"],
        [await send.dealPatch({ value: TOO_LARGE_VALUE }), "E_DEAL_022"],
        [await send.lead({ value: TOO_LARGE_VALUE }), "E_LEAD_010"],
      ] as const;
      for (const [res, id] of refused) {
        expect(res.status).toBe(400);
        expect(await errorId(res)).toBe(id);
      }
      for (const res of [
        await send.deal({ value: LARGEST_VALUE }),
        await send.lead({ value: LARGEST_VALUE }),
      ]) {
        expect(res.status).toBe(201);
        expect(await res.json()).toMatchObject({ value: "999999999999.99" });
      }
    });
  });
});
