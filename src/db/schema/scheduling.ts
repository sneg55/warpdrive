import { sql } from "drizzle-orm";
import {
  bigserial,
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import {
  BOOKING_STATUS,
  type BookingAnswer,
  CANCELLED_BY,
  GOOGLE_SYNC_STATUS,
  type InviteeField,
  LINK_KIND,
  SCHEDULING_LIMITS,
  VIDEO_MODE,
  type WeeklyHours,
} from "@/constants/scheduling";
import { activities } from "./activities";
import { activityTypes } from "./activityTypes";
import { deals } from "./deals";
import { citext, users } from "./identity";
import { persons } from "./persons";

export const schedulingLinkKind = pgEnum("scheduling_link_kind", LINK_KIND);
export const schedulingVideoMode = pgEnum("scheduling_video_mode", VIDEO_MODE);
export const schedulingBookingStatus = pgEnum("scheduling_booking_status", BOOKING_STATUS);
export const schedulingCancelledBy = pgEnum("scheduling_cancelled_by", CANCELLED_BY);
export const schedulingGoogleStatus = pgEnum("scheduling_google_status", GOOGLE_SYNC_STATUS);

export const schedulingLinks = pgTable(
  "scheduling_links",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    ownerId: uuid("owner_id")
      .notNull()
      .references(() => users.id),
    kind: schedulingLinkKind("kind").notNull(),
    meetingName: text("meeting_name").notNull(),
    durationMinutes: integer("duration_minutes")
      .notNull()
      .default(SCHEDULING_LIMITS.durationDefaultMinutes),
    description: text("description"),
    location: text("location"),
    videoMode: schedulingVideoMode("video_mode").notNull().default("google_meet"),
    videoUrl: text("video_url"),
    companyName: text("company_name"),
    footer: text("footer"),
    activityTypeId: uuid("activity_type_id")
      .notNull()
      .references(() => activityTypes.id),
    inviteeFields: jsonb("invitee_fields").$type<InviteeField[]>().notNull().default([]),
    requiresEmailCode: boolean("requires_email_code").notNull().default(false),
    timeZone: text("time_zone").notNull(),
    weeklyHours: jsonb("weekly_hours").$type<WeeklyHours>(),
    bufferBeforeMinutes: integer("buffer_before_minutes")
      .notNull()
      .default(SCHEDULING_LIMITS.bufferDefaultMinutes),
    bufferAfterMinutes: integer("buffer_after_minutes")
      .notNull()
      .default(SCHEDULING_LIMITS.bufferDefaultMinutes),
    minimumNoticeMinutes: integer("minimum_notice_minutes")
      .notNull()
      .default(SCHEDULING_LIMITS.minimumNoticeDefaultMinutes),
    daysAhead: integer("days_ahead").notNull().default(SCHEDULING_LIMITS.daysAheadDefault),
    openFrom: date("open_from"),
    openUntil: date("open_until"),
    offeredStarts: jsonb("offered_starts").$type<string[]>(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
  },
  (t) => [
    index("scheduling_links_owner_idx").on(t.ownerId),
    check(
      "scheduling_link_fixed_url_has_url",
      sql`${t.videoMode} <> 'fixed_url' OR ${t.videoUrl} IS NOT NULL`,
    ),
    check(
      "scheduling_link_specific_has_starts",
      sql`${t.kind} <> 'specific' OR ${t.offeredStarts} IS NOT NULL`,
    ),
    check(
      "scheduling_link_general_has_hours",
      sql`${t.kind} <> 'general' OR ${t.weeklyHours} IS NOT NULL`,
    ),
  ],
);

export const schedulingShares = pgTable(
  "scheduling_shares",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    linkId: uuid("link_id")
      .notNull()
      .references(() => schedulingLinks.id),
    token: text("token").notNull().unique(),
    dealId: uuid("deal_id").references(() => deals.id, { onDelete: "set null" }),
    personId: uuid("person_id").references(() => persons.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("scheduling_shares_link_idx").on(t.linkId),
    index("scheduling_shares_deal_idx").on(t.dealId),
    index("scheduling_shares_person_idx").on(t.personId),
  ],
);

export const schedulingBookings = pgTable(
  "scheduling_bookings",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    linkId: uuid("link_id")
      .notNull()
      .references(() => schedulingLinks.id),
    shareId: uuid("share_id")
      .notNull()
      .references(() => schedulingShares.id),
    hostId: uuid("host_id")
      .notNull()
      .references(() => users.id),
    activityId: uuid("activity_id")
      .notNull()
      .unique()
      .references(() => activities.id),
    inviteeName: text("invitee_name").notNull(),
    inviteeEmail: citext("invitee_email").notNull(),
    inviteeTimeZone: text("invitee_time_zone").notNull(),
    answers: jsonb("answers").$type<BookingAnswer[]>().notNull().default([]),
    meetingName: text("meeting_name").notNull(),
    durationMinutes: integer("duration_minutes").notNull(),
    description: text("description"),
    videoMode: schedulingVideoMode("video_mode").notNull(),
    videoUrl: text("video_url"),
    status: schedulingBookingStatus("status").notNull().default("booked"),
    cancelledBy: schedulingCancelledBy("cancelled_by"),
    manageToken: text("manage_token").notNull().unique(),
    idempotencyKey: text("idempotency_key").notNull().unique(),
    googleEventId: text("google_event_id").notNull(),
    googleStatus: schedulingGoogleStatus("google_status").notNull().default("pending"),
    googleErrorId: text("google_error_id"),
    googleRevision: integer("google_revision").notNull().default(0),
    googleMeetUrl: text("google_meet_url"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    index("scheduling_bookings_link_idx").on(t.linkId),
    index("scheduling_bookings_host_idx").on(t.hostId),
    index("scheduling_bookings_invitee_email_idx").on(t.inviteeEmail),
  ],
);

export const schedulingEmailCodes = pgTable(
  "scheduling_email_codes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    sequence: bigserial("sequence", { mode: "number" }).notNull(),
    linkId: uuid("link_id")
      .notNull()
      .references(() => schedulingLinks.id),
    email: citext("email").notNull(),
    mailbox: citext("mailbox").notNull(),
    codeHash: text("code_hash").notNull(),
    wrongGuesses: integer("wrong_guesses").notNull().default(0),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    usedAt: timestamp("used_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("scheduling_email_codes_link_email_idx").on(t.linkId, t.email),
    index("scheduling_email_codes_mailbox_idx").on(t.mailbox),
  ],
);

export type SchedulingLink = typeof schedulingLinks.$inferSelect;
export type SchedulingShare = typeof schedulingShares.$inferSelect;
export type SchedulingBooking = typeof schedulingBookings.$inferSelect;
