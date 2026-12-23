import { describe, expect, test } from "vitest";
import { withTestDb } from "@/db/testing";
import { patchDeal, postDeals } from "./dealsApi";
import {
  apiGet,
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
import { getOrganizations, patchOrganization, postOrganizations } from "./orgsApi";
import { postPersons } from "./personsApi";

type Db = Parameters<Parameters<typeof withTestDb>[0]>[0];

const NUL_TEXT = "a\u0000b";
const LARGEST_VALUE = 999_999_999_999.99;
const TOO_LARGE_VALUE = 1_000_000_000_000;
const LARGEST_EMPLOYEE_COUNT = 2_147_483_647;
const ORGS_URL = "http://localhost/api/v1/organizations";

async function setup(db: Db) {
  const { userId, token } = await seedCaller(db);
  const { pipelineId, first: stageId } = await seedBoard(db);
  await seedOrderField(db);
  const deal = await seedDeal(db, { pipelineId, stageId, ownerId: userId });
  const person = await postPersons(db, apiSend(token, "POST", { name: "Jane" }), SIG());
  const { id: personId } = (await person.json()) as { id: string };
  const org = await postOrganizations(db, apiSend(token, "POST", { name: "Acme" }), SIG());
  const { id: orgId } = (await org.json()) as { id: string };
  return {
    deal: (body: object) =>
      postDeals(db, apiSend(token, "POST", { title: "A", pipelineId, stageId, ...body }), SIG()),
    dealPatch: (body: object) => patchDeal(db, apiSend(token, "PATCH", body), SIG(), deal.id),
    lead: (body: object) =>
      postLeads(db, apiSend(token, "POST", { title: "A", personId, ...body }), SIG()),
    note: (body: object) =>
      postNotes(db, apiSend(token, "POST", { dealId: deal.id, ...body }), SIG()),
    person: (body: object) => postPersons(db, apiSend(token, "POST", body), SIG()),
    org: (body: object) => postOrganizations(db, apiSend(token, "POST", body), SIG()),
    orgPatch: (body: object) => patchOrganization(db, apiSend(token, "PATCH", body), SIG(), orgId),
    orgLookup: (name: string) =>
      getOrganizations(db, apiGet(token, `${ORGS_URL}?name=${encodeURIComponent(name)}`), SIG()),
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
        await send.org({ name: NUL_TEXT }),
        await send.orgPatch({ industry: NUL_TEXT }),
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

  test("an organization number over the column limit answers 400, and the largest is stored", async () => {
    await withTestDb(async (db) => {
      const send = await setup(db);
      for (const body of [
        { employeeCount: LARGEST_EMPLOYEE_COUNT + 1 },
        { annualRevenue: String(TOO_LARGE_VALUE) },
      ]) {
        const res = await send.orgPatch(body);
        expect(res.status).toBe(400);
        expect(await errorId(res)).toBe("E_CONTACT_008");
      }
      const largest = { employeeCount: LARGEST_EMPLOYEE_COUNT, annualRevenue: "999999999999.99" };
      const stored = await send.orgPatch(largest);
      expect(stored.status).toBe(200);
      expect(await stored.json()).toMatchObject(largest);
    });
  });

  test("a NUL character in the organization name query answers 400 E_API_005", async () => {
    await withTestDb(async (db) => {
      const send = await setup(db);
      const res = await send.orgLookup(NUL_TEXT);
      expect(res.status).toBe(400);
      expect(await errorId(res)).toBe("E_API_005");
    });
  });
});
