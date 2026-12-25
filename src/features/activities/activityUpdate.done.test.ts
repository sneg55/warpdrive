import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ERROR_IDS } from "@/constants/errorIds";
import type { PermissionFlagKey } from "@/constants/permissionFlags";
import { activities, activityTypes, deals } from "@/db/schema";
import { seedPipelineWithStages, seedUser } from "@/db/testing/factories";
import type { PermSetUser } from "@/features/permissions/effective";
import { makeTestDb } from "@/test/db";
import { updateActivity } from "./activityUpdate";
import { completeActivity, createActivity } from "./repo";

let ctx: Awaited<ReturnType<typeof makeTestDb>>;
beforeAll(async () => {
  ctx = await makeTestDb();
});
afterAll(async () => {
  await ctx.close();
});

const signal = new AbortController().signal;
const actorOf = (id: string, flags: PermissionFlagKey[] = ["activity.create"]): PermSetUser => ({
  id,
  type: "regular",
  isActive: true,
  groupIds: new Set(),
  flags: new Set(flags),
});

async function openCall() {
  const owner = await seedUser(ctx.db);
  const pipe = await seedPipelineWithStages(ctx.db, ["Lead"]);
  const [deal] = await ctx.db
    .insert(deals)
    .values({
      title: "D",
      pipelineId: pipe.pipeline.id,
      stageId: pipe.stages[0]?.id ?? "",
      ownerId: owner.id,
      visibilityLevel: "all",
    })
    .returning();
  const [type] = await ctx.db.select().from(activityTypes).where(eq(activityTypes.key, "call"));
  const actor = actorOf(owner.id);
  const made = await createActivity(
    ctx.db,
    actor,
    {
      typeId: type?.id ?? "",
      subject: "Call",
      dealId: deal?.id ?? "",
      dueAt: "2030-07-10T10:00:00.000Z",
      durationMinutes: null,
      personId: null,
      orgId: null,
      guestPersonIds: [],
      participantUserIds: [],
      customFields: {},
    },
    signal,
  );
  if (!made.ok) throw made.error;
  const stored = async () =>
    (await ctx.db.select().from(activities).where(eq(activities.id, made.value.id)))[0];
  const nextOnDeal = async () =>
    (
      await ctx.db
        .select({ next: deals.nextActivityAt })
        .from(deals)
        .where(eq(deals.id, deal?.id ?? ""))
    )[0]?.next;
  return { actor, id: made.value.id, stored, nextOnDeal };
}

describe("updateActivity with a done state", () => {
  it("completes and edits in one save, and the deal has no next activity left", async () => {
    const call = await openCall();
    expect(await call.nextOnDeal()).not.toBeNull();

    const input = { id: call.id, subject: "Called", done: true };
    expect(await updateActivity(ctx.db, call.actor, input, signal)).toMatchObject({ ok: true });

    expect(await call.stored()).toMatchObject({ subject: "Called", done: true });
    expect((await call.stored())?.doneAt).toBeInstanceOf(Date);
    expect(await call.nextOnDeal()).toBeNull();
  });

  it("reopens, and gives the deal its next activity back", async () => {
    const call = await openCall();
    await completeActivity(ctx.db, call.actor, call.id, true, signal);

    await updateActivity(ctx.db, call.actor, { id: call.id, done: false }, signal);

    expect(await call.stored()).toMatchObject({ done: false, doneAt: null });
    expect(await call.nextOnDeal()).not.toBeNull();
  });

  it("keeps the time it was first done when someone else completed it meanwhile", async () => {
    const call = await openCall();
    await completeActivity(ctx.db, call.actor, call.id, true, signal);
    const doneAt = (await call.stored())?.doneAt;

    await updateActivity(ctx.db, call.actor, { id: call.id, done: true }, signal);

    expect((await call.stored())?.doneAt).toEqual(doneAt);
  });

  it("saves nothing for an editor who may not complete the activity", async () => {
    const call = await openCall();
    const colleague = await seedUser(ctx.db);
    const editor = actorOf(colleague.id, ["activity.edit_any"]);
    const input = { id: call.id, subject: "Changed", done: true };

    expect(await completeActivity(ctx.db, editor, call.id, true, signal)).toMatchObject({
      ok: false,
      error: { id: ERROR_IDS.PERM_DENIED },
    });
    expect(await updateActivity(ctx.db, editor, input, signal)).toMatchObject({
      ok: false,
      error: { id: ERROR_IDS.PERM_DENIED },
    });
    expect(await call.stored()).toMatchObject({ subject: "Call", done: false });
    const renamed = { id: call.id, subject: "Changed" };
    expect(await updateActivity(ctx.db, editor, renamed, signal)).toMatchObject({ ok: true });
  });
});
