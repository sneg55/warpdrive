import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { ERROR_IDS } from "@/constants/errorIds";
import { deals, persons, schedulingShares } from "@/db/schema";
import { seedPipelineWithStages } from "@/db/testing/factories";
import { makeTestDb } from "@/test/db";

const harness = vi.hoisted(() => ({ db: null as unknown, actor: null as unknown }));

vi.mock("@/server/trpc/context", () => ({
  createContext: () => Promise.resolve({ actor: harness.actor, db: harness.db }),
}));
vi.mock("@/features/identity/actions/shared", () => ({
  guardCsrf: () => Promise.resolve({ ok: true }),
}));

import { shareLinkAction } from "./actions";
import { generalInput, seedOwner, signal, typeId } from "./linkFixtures.test-helpers";
import { createLink } from "./linksRepo";

let h: Awaited<ReturnType<typeof makeTestDb>>;

beforeAll(async () => {
  h = await makeTestDb();
  harness.db = h.db;
}, 60_000);
afterAll(async () => {
  await h.close();
});

async function scene(levels: { deal: "all" | "owner"; person: "all" | "owner" }) {
  const owner = await seedOwner(h.db);
  const other = await seedOwner(h.db);
  harness.actor = owner;
  const link = await createLink(h.db, owner, generalInput(await typeId(h.db)), signal);
  if (!link.ok) throw new Error(link.error.id);
  const p = await seedPipelineWithStages(h.db, ["A"]);
  const [deal] = await h.db
    .insert(deals)
    .values({
      title: "Deal",
      pipelineId: p.pipeline.id,
      stageId: p.stages[0]?.id ?? "",
      ownerId: other.id,
      visibilityLevel: levels.deal,
    })
    .returning();
  const [person] = await h.db
    .insert(persons)
    .values({ name: "Jane", ownerId: other.id, visibilityLevel: levels.person })
    .returning();
  return { linkId: link.value.id, dealId: deal?.id ?? "", personId: person?.id ?? "" };
}

async function sharedRecords(linkId: string, url: string) {
  const rows = await h.db
    .select()
    .from(schedulingShares)
    .where(eq(schedulingShares.linkId, linkId));
  const share = rows.find((row) => url.endsWith(row.token));
  return { dealId: share?.dealId, personId: share?.personId };
}

describe("shareLinkAction, records the sender cannot see", () => {
  it.each([
    ["person", { deal: "all", person: "owner" }],
    ["deal", { deal: "owner", person: "all" }],
  ] as const)("leaves out a hidden %s when asked to", async (hidden, levels) => {
    const made = await scene(levels);
    const result = await shareLinkAction({ ...made, omitHidden: true }, "t");
    if (!result.ok) throw new Error(result.error.id);

    expect(await sharedRecords(made.linkId, result.value.url)).toEqual({
      dealId: hidden === "deal" ? null : made.dealId,
      personId: hidden === "person" ? null : made.personId,
    });
  });

  it("still refuses when not asked to leave them out", async () => {
    const made = await scene({ deal: "all", person: "owner" });
    expect(await shareLinkAction(made, "t")).toMatchObject({
      ok: false,
      error: { id: ERROR_IDS.CONTACT_NOT_FOUND },
    });
  });
});
