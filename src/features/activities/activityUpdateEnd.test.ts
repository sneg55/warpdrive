import { eq } from "drizzle-orm";
import { afterAll, beforeAll, expect, it } from "vitest";
import { ERROR_IDS } from "@/constants/errorIds";
import { activityTypes, deals } from "@/db/schema";
import { seedPipelineWithStages, seedUser } from "@/db/testing/factories";
import type { PermSetUser } from "@/features/permissions/effective";
import { makeTestDb } from "@/test/db";
import { updateActivity } from "./activityUpdate";
import { createActivity } from "./repo";

const START = "2026-07-10T09:00:00.000Z";
const END = "2026-07-10T09:30:00.000Z";

let ctx: Awaited<ReturnType<typeof makeTestDb>>;
beforeAll(async () => {
  ctx = await makeTestDb();
});
afterAll(async () => {
  await ctx.close();
});

const SIG = () => new AbortController().signal;

async function seedMeeting(times: { dueAt: string | null; endAt: string | null }) {
  const user = await seedUser(ctx.db);
  const actor: PermSetUser = {
    id: user.id,
    type: user.isAdmin ? "admin" : "regular",
    isActive: true,
    groupIds: new Set(),
    flags: new Set(["activity.create"]),
  };
  const pipe = await seedPipelineWithStages(ctx.db, ["Lead"]);
  const [deal] = await ctx.db
    .insert(deals)
    .values({
      title: "D",
      pipelineId: pipe.pipeline.id,
      stageId: pipe.stages[0]!.id,
      ownerId: user.id,
      visibilityLevel: "all",
    })
    .returning();
  if (!deal) throw new Error("deal seed failed");
  const [type] = await ctx.db.select().from(activityTypes).where(eq(activityTypes.key, "call"));
  if (!type) throw new Error("activity type 'call' not found");

  const created = await createActivity(
    ctx.db,
    actor,
    { typeId: type.id, subject: "Meeting", dealId: deal.id, ...times },
    SIG(),
  );
  if (!created.ok) throw new Error("activity creation failed");
  return { actor, id: created.value.id };
}

async function endAfterUpdate(
  seeded: { dueAt: string | null; endAt: string | null },
  patch: { dueAt?: string | null; endAt?: string | null },
) {
  const { actor, id } = await seedMeeting(seeded);
  const r = await updateActivity(ctx.db, actor, { id, ...patch }, SIG());
  if (!r.ok) return r.error.id;
  return r.value.endAt?.toISOString() ?? null;
}

it.each<[string, object, number | null]>([
  ["an end alone", { endAt: "2026-07-10T10:15:00.000Z" }, 75],
  ["an end at the start", { endAt: START }, null],
  ["an end on a later day", { endAt: "2026-07-11T10:00:00.000Z" }, null],
  ["an end with its own length", { endAt: END, durationMinutes: 20 }, 20],
  ["no end", { location: "Room 1" }, 45],
  ["a cleared end", { endAt: null }, 45],
])("stores the length from the stored start when sent %s", async (_, patch, minutes) => {
  const { actor, id } = await seedMeeting({ dueAt: START, endAt: null });
  await updateActivity(ctx.db, actor, { id, durationMinutes: 45 }, SIG());

  expect(await updateActivity(ctx.db, actor, { id, ...patch }, SIG())).toMatchObject({
    ok: true,
    value: { dueAt: new Date(START), durationMinutes: minutes },
  });
});

it.each<[string, object, string]>([
  ["a length alone", { durationMinutes: 75 }, "2026-07-10T10:15:00.000Z"],
  [
    "a new start and a length",
    { dueAt: "2026-07-10T11:00:00.000Z", durationMinutes: 75 },
    "2026-07-10T12:15:00.000Z",
  ],
  ["a cleared length", { durationMinutes: null }, END],
  ["its own end next to a length", { endAt: END, durationMinutes: 75 }, END],
])("keeps the stored end in step when sent %s", async (_, patch, expected) => {
  const { actor, id } = await seedMeeting({ dueAt: START, endAt: END });
  expect(await updateActivity(ctx.db, actor, { id, ...patch }, SIG())).toMatchObject({
    ok: true,
    value: { endAt: new Date(expected) },
  });
});

it("stores no end for a length alone when there was none", async () => {
  const { actor, id } = await seedMeeting({ dueAt: START, endAt: null });
  expect(await updateActivity(ctx.db, actor, { id, durationMinutes: 75 }, SIG())).toMatchObject({
    ok: true,
    value: { endAt: null, durationMinutes: 75 },
  });
});

it("moves the end with the start when no end is sent", async () => {
  const end = await endAfterUpdate(
    { dueAt: START, endAt: END },
    { dueAt: "2026-07-10T11:00:00.000Z" },
  );
  expect(end).toBe("2026-07-10T11:30:00.000Z");
});

it("keeps the length when moved earlier", async () => {
  const end = await endAfterUpdate(
    { dueAt: START, endAt: END },
    { dueAt: "2026-07-10T08:00:00.000Z" },
  );
  expect(end).toBe("2026-07-10T08:30:00.000Z");
});

it("keeps an end the caller sent", async () => {
  const end = await endAfterUpdate(
    { dueAt: START, endAt: END },
    { dueAt: "2026-07-10T11:00:00.000Z", endAt: "2026-07-10T12:00:00.000Z" },
  );
  expect(end).toBe("2026-07-10T12:00:00.000Z");
});

it("clears the end when the caller moves the start and sends a null end", async () => {
  const end = await endAfterUpdate(
    { dueAt: START, endAt: END },
    { dueAt: "2026-07-10T11:00:00.000Z", endAt: null },
  );
  expect(end).toBeNull();
});

it("still refuses an end before the start", async () => {
  const end = await endAfterUpdate(
    { dueAt: START, endAt: END },
    { endAt: "2026-07-10T08:00:00.000Z" },
  );
  expect(end).toBe(ERROR_IDS.ACTIVITY_END_BEFORE_START);
});

it("leaves the end alone when the date is cleared", async () => {
  const end = await endAfterUpdate({ dueAt: START, endAt: END }, { dueAt: null });
  expect(end).toBe(END);
});

it("leaves the end alone when there was no start", async () => {
  const end = await endAfterUpdate(
    { dueAt: null, endAt: END },
    { dueAt: "2026-07-10T08:00:00.000Z" },
  );
  expect(end).toBe(END);
});
