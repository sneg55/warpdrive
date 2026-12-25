import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ERROR_IDS } from "@/constants/errorIds";
import { SHARE_CODE_CHARS } from "@/constants/scheduling";
import { schedulingLinks } from "@/db/schema";
import type { PermSetUser } from "@/features/permissions/effective";
import { makeTestDb } from "@/test/db";
import {
  generalInput,
  inDays,
  seedOwner,
  signal,
  specificInput,
  typeId,
} from "./linkFixtures.test-helpers";
import { listLinks } from "./linkList";
import { createLink, deleteLink, getLink, updateLink } from "./linksRepo";
import type { LinkInput } from "./schemas";

let h: Awaited<ReturnType<typeof makeTestDb>>;
let meeting: string;

beforeAll(async () => {
  h = await makeTestDb();
  meeting = await typeId(h.db);
}, 60_000);
afterAll(async () => {
  await h.close();
});

const refused = (id: string) => ({ ok: false, error: { id } });

async function made(owner: PermSetUser, input: LinkInput) {
  const r = await createLink(h.db, owner, input, signal);
  if (!r.ok) throw new Error(r.error.id);
  return r.value;
}

describe("updateLink", () => {
  it("replaces every field, clearing a video URL the new mode does not use", async () => {
    const owner = await seedOwner(h.db);
    const link = await made(owner, {
      ...generalInput(meeting),
      videoMode: "fixed_url",
      videoUrl: "https://zoom.us/j/1",
      footer: "bye",
    });
    const r = await updateLink(
      h.db,
      owner,
      link.id,
      { ...generalInput(meeting), meetingName: "Demo", videoMode: "none" },
      signal,
    );
    expect(r).toMatchObject({
      ok: true,
      value: { meetingName: "Demo", videoUrl: null, footer: null },
    });
  });

  it("gives an address with the new name and the same code after a rename", async () => {
    const owner = await seedOwner(h.db);
    const link = await made(owner, generalInput(meeting));
    const renamed = { ...generalInput(meeting), meetingName: "Demo" };
    const r = await updateLink(h.db, owner, link.id, renamed, signal);
    if (!r.ok) throw new Error(r.error.id);
    const code = link.url.slice(-SHARE_CODE_CHARS);
    expect(link.url.endsWith(`/intro-call-${code}`)).toBe(true);
    expect(r.value.url).toBe(link.url.replace(`/intro-call-${code}`, `/demo-${code}`));
  });

  it("keeps a past start the link already had and refuses a new past one", async () => {
    const owner = await seedOwner(h.db);
    const link = await made(owner, specificInput(meeting));
    const old = inDays(-2);
    await h.db
      .update(schedulingLinks)
      .set({ offeredStarts: [old] })
      .where(eq(schedulingLinks.id, link.id));

    const kept = specificInput(meeting, [old.replace("Z", "+00:00"), inDays(2)]);
    expect((await updateLink(h.db, owner, link.id, kept, signal)).ok).toBe(true);
    const added = specificInput(meeting, [old, inDays(-1)]);
    expect(await updateLink(h.db, owner, link.id, added, signal)).toMatchObject(
      refused(ERROR_IDS.SCHED_INPUT_INVALID),
    );
  });

  it("refuses to change the kind", async () => {
    const owner = await seedOwner(h.db);
    const link = await made(owner, generalInput(meeting));
    expect(await updateLink(h.db, owner, link.id, specificInput(meeting), signal)).toMatchObject(
      refused(ERROR_IDS.SCHED_INPUT_INVALID),
    );
  });

  it("works once the calendar is disconnected", async () => {
    const owner = await seedOwner(h.db);
    const link = await made(owner, generalInput(meeting));
    await h.db.execute(sql`DELETE FROM email_accounts WHERE user_id = ${owner.id}`);
    expect((await updateLink(h.db, owner, link.id, generalInput(meeting), signal)).ok).toBe(true);
    expect((await deleteLink(h.db, owner, link.id, signal)).ok).toBe(true);
  });

  it("treats another user's link as missing, admin or not", async () => {
    const owner = await seedOwner(h.db);
    const other = await seedOwner(h.db);
    const link = await made(owner, generalInput(meeting));
    const notFound = refused(ERROR_IDS.SCHED_LINK_NOT_FOUND);

    for (const actor of [other, { ...other, type: "admin" as const }]) {
      expect(await updateLink(h.db, actor, link.id, generalInput(meeting), signal)).toMatchObject(
        notFound,
      );
      expect(await deleteLink(h.db, actor, link.id, signal)).toMatchObject(notFound);
      expect(await getLink(h.db, actor.id, link.id, signal)).toMatchObject(notFound);
    }
    expect((await listLinks(h.db, owner.id, signal)).map((l) => l.id)).toEqual([link.id]);
  });
});

describe("deleteLink", () => {
  it("keeps the row but hides it from every read and write", async () => {
    const owner = await seedOwner(h.db);
    const link = await made(owner, generalInput(meeting));
    const notFound = refused(ERROR_IDS.SCHED_LINK_NOT_FOUND);

    expect(await deleteLink(h.db, owner, link.id, signal)).toEqual({
      ok: true,
      value: { id: link.id },
    });

    expect(await listLinks(h.db, owner.id, signal)).toEqual([]);
    expect(await getLink(h.db, owner.id, link.id, signal)).toMatchObject(notFound);
    expect(await updateLink(h.db, owner, link.id, generalInput(meeting), signal)).toMatchObject(
      notFound,
    );
    expect(await deleteLink(h.db, owner, link.id, signal)).toMatchObject(notFound);
    const rows = await h.db.select().from(schedulingLinks).where(eq(schedulingLinks.id, link.id));
    expect(rows).toHaveLength(1);
  });
});
