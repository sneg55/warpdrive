import { eq } from "drizzle-orm";
import { afterAll, beforeAll, expect, it } from "vitest";
import { SHARE_CODE_CHARS } from "@/constants/scheduling";
import { schedulingLinks, schedulingShares } from "@/db/schema";
import { makeTestDb } from "@/test/db";
import { generalInput, seedOwner, signal, typeId } from "./linkFixtures.test-helpers";
import { listLinks } from "./linkList";
import { updateLink } from "./linksRepo";

let h: Awaited<ReturnType<typeof makeTestDb>>;

beforeAll(async () => {
  h = await makeTestDb();
}, 60_000);
afterAll(async () => {
  await h.close();
});

async function linkWithoutShare() {
  const owner = await seedOwner(h.db);
  const input = generalInput(await typeId(h.db));
  const [link] = await h.db
    .insert(schedulingLinks)
    .values({ ...input, ownerId: owner.id })
    .returning();
  return { owner, input, linkId: link?.id ?? "" };
}

const sharesOf = async (linkId: string) =>
  (await h.db.select().from(schedulingShares).where(eq(schedulingShares.linkId, linkId))).map(
    ({ token, dealId, personId }) => [token, dealId, personId],
  );
const codeIn = (url: string | undefined) => url?.slice(-SHARE_CODE_CHARS);

it("gives a link without a plain share one when it is listed, and keeps it", async () => {
  const { owner, linkId } = await linkWithoutShare();

  const [first] = await listLinks(h.db, owner.id, signal);
  const [again] = await listLinks(h.db, owner.id, signal);

  expect(await sharesOf(linkId)).toEqual([[codeIn(first?.url), null, null]]);
  expect(again?.url).toBe(first?.url);
});

it("gives a link without a plain share one when it is edited", async () => {
  const { owner, input, linkId } = await linkWithoutShare();

  const saved = await updateLink(h.db, owner, linkId, input, signal);

  if (!saved.ok) throw new Error(saved.error.id);
  expect(await sharesOf(linkId)).toEqual([[codeIn(saved.value.url), null, null]]);
});
