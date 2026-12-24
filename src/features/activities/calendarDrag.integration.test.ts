import { eq } from "drizzle-orm";
import { afterAll, beforeAll, expect, it } from "vitest";
import { ERROR_IDS } from "@/constants/errorIds";
import { activities, activityTypes, deals } from "@/db/schema";
import { seedPipelineWithStages, seedUser } from "@/db/testing/factories";
import type { PermSetUser } from "@/features/permissions/effective";
import { makeTestDb } from "@/test/db";
import { localZone } from "@/test/localZone";
import { updateActivity } from "./activityUpdate";
import { type CalendarActivity, calendarRange } from "./calendar";
import { moveActivity, reschedulePatch, resizeActivity } from "./calendarDrag";
import { createActivity } from "./repo";
import { HOUR_HEIGHT_PX } from "./weekAgenda";

let ctx: Awaited<ReturnType<typeof makeTestDb>>;
beforeAll(async () => {
  ctx = await makeTestDb();
});
afterAll(async () => {
  await ctx.close();
});

const SIG = () => new AbortController().signal;
const DUE = new Date(2026, 6, 15, 9, 0);
const END = new Date(2026, 6, 15, 10, 0);

function makeActor(user: { id: string }): PermSetUser {
  return {
    id: user.id,
    type: "regular",
    isActive: true,
    groupIds: new Set(),
    flags: new Set(["activity.create"]),
  };
}

async function onCalendar(actor: PermSetUser, id: string): Promise<CalendarActivity> {
  const range = { from: new Date(2026, 6, 13), to: new Date(2026, 6, 20) };
  const found = (await calendarRange(ctx.db, actor, range, SIG())).find((a) => a.id === id);
  if (found === undefined) throw new Error("activity is not on the calendar");
  return found;
}

async function seedCall() {
  const owner = makeActor(await seedUser(ctx.db));
  const pipe = await seedPipelineWithStages(ctx.db, ["Lead"]);
  const [deal] = await ctx.db
    .insert(deals)
    .values({
      title: "D",
      pipelineId: pipe.pipeline.id,
      stageId: pipe.stages[0]!.id,
      ownerId: owner.id,
      visibilityLevel: "all",
    })
    .returning();
  const [type] = await ctx.db.select().from(activityTypes).where(eq(activityTypes.key, "call"));
  if (!deal || !type) throw new Error("seed failed");
  const created = await createActivity(
    ctx.db,
    owner,
    {
      typeId: type.id,
      subject: "Call",
      dealId: deal.id,
      dueAt: DUE.toISOString(),
      endAt: END.toISOString(),
      durationMinutes: 60,
      location: "Room 1",
    },
    SIG(),
  );
  if (!created.ok) throw new Error("activity creation failed");
  return { owner, id: created.value.id };
}

const twoDaysLater = { fromIso: "2026-07-15", toIso: "2026-07-17", deltaPx: 2 * HOUR_HEIGHT_PX };

it("stores a move and a resize made on the calendar, and nothing else", async () => {
  const { owner, id } = await seedCall();

  const before = await onCalendar(owner, id);
  const moved = moveActivity(before, twoDaysLater, localZone());
  if (moved === null) throw new Error("expected a move");
  expect((await updateActivity(ctx.db, owner, reschedulePatch(before, moved), SIG())).ok).toBe(
    true,
  );

  const stored = await onCalendar(owner, id);
  const resized = resizeActivity(stored, HOUR_HEIGHT_PX, localZone());
  if (resized === null) throw new Error("expected a resize");
  expect((await updateActivity(ctx.db, owner, reschedulePatch(stored, resized), SIG())).ok).toBe(
    true,
  );

  const [row] = await ctx.db.select().from(activities).where(eq(activities.id, id));
  expect(row).toMatchObject({
    dueAt: new Date(2026, 6, 17, 11, 0),
    endAt: new Date(2026, 6, 17, 13, 0),
    durationMinutes: 120,
    allDay: false,
    location: "Room 1",
    subject: "Call",
  });
});

it("refuses a move by a viewer who may see the activity but not edit it", async () => {
  const { id } = await seedCall();
  const viewer = makeActor(await seedUser(ctx.db));

  const before = await onCalendar(viewer, id);
  const moved = moveActivity(before, twoDaysLater, localZone());
  if (moved === null) throw new Error("expected a move");
  const result = await updateActivity(ctx.db, viewer, reschedulePatch(before, moved), SIG());

  expect(result.ok ? null : result.error.id).toBe(ERROR_IDS.PERM_DENIED);
  const [row] = await ctx.db.select().from(activities).where(eq(activities.id, id));
  expect(row?.dueAt).toEqual(DUE);
});
