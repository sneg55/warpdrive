import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import type { PermissionFlagKey } from "@/constants/permissionFlags";
import { CALENDAR_SCOPES } from "@/constants/scheduling";
import type { Db } from "@/db/client";
import { activities, activityTypes, schedulingBookings, schedulingShares } from "@/db/schema";
import { seedUser } from "@/db/testing/factories";
import type { PermSetUser } from "@/features/permissions/effective";

export { generalInput, inDays, specificInput } from "./linkTestInputs";

export const signal = new AbortController().signal;

export function actorFor(
  id: string,
  flags: PermissionFlagKey[] = ["activity.create"],
): PermSetUser {
  return { id, type: "regular", isActive: true, groupIds: new Set(), flags: new Set(flags) };
}

export async function typeId(db: Db, key = "meeting"): Promise<string> {
  const [row] = await db.select().from(activityTypes).where(eq(activityTypes.key, key));
  if (row === undefined) {
    throw new AppError(ERROR_IDS.DB_INSERT_FAILED, "activity type not seeded", { key });
  }
  return row.id;
}

export async function connectCalendar(
  db: Db,
  userId: string,
  scopes: readonly string[] = CALENDAR_SCOPES,
): Promise<void> {
  await db.execute(sql`
    INSERT INTO email_accounts (user_id, email_address, scopes, status)
    VALUES (${userId}, ${`${userId}@example.com`}, ${JSON.stringify(scopes)}::jsonb, 'connected')`);
}

type BookingValues = typeof schedulingBookings.$inferInsert;

export async function insertBooking(
  db: Db,
  a: Partial<BookingValues> & { linkId: string; hostId: string; typeId: string; dueAt: Date },
) {
  const { typeId: activityType, dueAt, ...patch } = a;
  const [share] = await db
    .insert(schedulingShares)
    .values({ linkId: a.linkId, token: randomUUID() })
    .returning();
  const [activity] = await db
    .insert(activities)
    .values({
      typeId: activityType,
      subject: "m",
      ownerId: a.hostId,
      assigneeId: a.hostId,
      dueAt,
    })
    .returning();
  const [booking] = await db
    .insert(schedulingBookings)
    .values({
      shareId: share?.id ?? "",
      activityId: activity?.id ?? "",
      inviteeName: "Jane",
      inviteeEmail: "jane@example.com",
      inviteeTimeZone: "UTC",
      meetingName: "m",
      durationMinutes: 30,
      videoMode: "none",
      manageToken: randomUUID(),
      idempotencyKey: randomUUID(),
      googleEventId: "abcde",
      ...patch,
    })
    .returning();
  if (booking === undefined) {
    throw new AppError(ERROR_IDS.DB_INSERT_FAILED, "booking fixture returned no row");
  }
  return booking;
}

export async function seedOwner(db: Db): Promise<PermSetUser> {
  const user = await seedUser(db);
  await connectCalendar(db, user.id);
  return actorFor(user.id);
}
