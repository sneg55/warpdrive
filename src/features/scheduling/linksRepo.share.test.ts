import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { schedulingLinks, schedulingShares } from "@/db/schema";
import { makeTestDb } from "@/test/db";
import { generalInput, seedOwner, signal, typeId } from "./linkFixtures.test-helpers";
import { createLink } from "./linksRepo";

const REPEATED_TOKEN = "samecodexx";
vi.mock("./token", () => ({ newShareCode: () => REPEATED_TOKEN }));

let h: Awaited<ReturnType<typeof makeTestDb>>;

beforeAll(async () => {
  h = await makeTestDb();
}, 60_000);
afterAll(async () => {
  await h.close();
});

describe("the plain share of a new link", () => {
  it("is saved with the link, and the link is not saved without it", async () => {
    const owner = await seedOwner(h.db);
    const input = generalInput(await typeId(h.db));

    const first = await createLink(h.db, owner, input, signal);
    if (!first.ok) throw new Error(first.error.id);
    expect(await h.db.select().from(schedulingShares)).toMatchObject([
      { linkId: first.value.id, token: REPEATED_TOKEN, dealId: null, personId: null },
    ]);

    await expect(createLink(h.db, owner, input, signal)).rejects.toThrow();
    const links = await h.db
      .select({ id: schedulingLinks.id })
      .from(schedulingLinks)
      .where(eq(schedulingLinks.ownerId, owner.id));
    expect(links).toEqual([{ id: first.value.id }]);
  });
});
