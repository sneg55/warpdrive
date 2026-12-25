CREATE TYPE "public"."scheduling_booking_status" AS ENUM('booked', 'cancelled');--> statement-breakpoint
CREATE TYPE "public"."scheduling_cancelled_by" AS ENUM('invitee', 'owner');--> statement-breakpoint
CREATE TYPE "public"."scheduling_google_status" AS ENUM('pending', 'synced', 'failed');--> statement-breakpoint
CREATE TYPE "public"."scheduling_link_kind" AS ENUM('general', 'specific');--> statement-breakpoint
CREATE TYPE "public"."scheduling_video_mode" AS ENUM('none', 'google_meet', 'fixed_url');--> statement-breakpoint
ALTER TYPE "public"."notification_type" ADD VALUE 'meeting_booked';--> statement-breakpoint
ALTER TYPE "public"."notification_type" ADD VALUE 'meeting_changed';--> statement-breakpoint
ALTER TYPE "public"."notification_type" ADD VALUE 'meeting_invite_failed';--> statement-breakpoint
CREATE TABLE "scheduling_bookings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"link_id" uuid NOT NULL,
	"share_id" uuid NOT NULL,
	"host_id" uuid NOT NULL,
	"activity_id" uuid NOT NULL,
	"invitee_name" text NOT NULL,
	"invitee_email" "citext" NOT NULL,
	"invitee_time_zone" text NOT NULL,
	"answers" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"meeting_name" text NOT NULL,
	"duration_minutes" integer NOT NULL,
	"description" text,
	"video_mode" "scheduling_video_mode" NOT NULL,
	"video_url" text,
	"status" "scheduling_booking_status" DEFAULT 'booked' NOT NULL,
	"cancelled_by" "scheduling_cancelled_by",
	"manage_token" text NOT NULL,
	"idempotency_key" text NOT NULL,
	"google_event_id" text NOT NULL,
	"google_status" "scheduling_google_status" DEFAULT 'pending' NOT NULL,
	"google_error_id" text,
	"google_revision" integer DEFAULT 0 NOT NULL,
	"google_meet_url" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "scheduling_bookings_activity_id_unique" UNIQUE("activity_id"),
	CONSTRAINT "scheduling_bookings_manage_token_unique" UNIQUE("manage_token"),
	CONSTRAINT "scheduling_bookings_idempotency_key_unique" UNIQUE("idempotency_key")
);
--> statement-breakpoint
CREATE TABLE "scheduling_links" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"owner_id" uuid NOT NULL,
	"kind" "scheduling_link_kind" NOT NULL,
	"meeting_name" text NOT NULL,
	"duration_minutes" integer DEFAULT 30 NOT NULL,
	"description" text,
	"location" text,
	"video_mode" "scheduling_video_mode" DEFAULT 'google_meet' NOT NULL,
	"video_url" text,
	"company_name" text,
	"footer" text,
	"activity_type_id" uuid NOT NULL,
	"invitee_fields" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"time_zone" text NOT NULL,
	"weekly_hours" jsonb,
	"buffer_before_minutes" integer DEFAULT 0 NOT NULL,
	"buffer_after_minutes" integer DEFAULT 0 NOT NULL,
	"minimum_notice_minutes" integer DEFAULT 240 NOT NULL,
	"days_ahead" integer DEFAULT 60 NOT NULL,
	"open_from" date,
	"open_until" date,
	"offered_starts" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "scheduling_link_fixed_url_has_url" CHECK ("scheduling_links"."video_mode" <> 'fixed_url' OR "scheduling_links"."video_url" IS NOT NULL),
	CONSTRAINT "scheduling_link_specific_has_starts" CHECK ("scheduling_links"."kind" <> 'specific' OR "scheduling_links"."offered_starts" IS NOT NULL),
	CONSTRAINT "scheduling_link_general_has_hours" CHECK ("scheduling_links"."kind" <> 'general' OR "scheduling_links"."weekly_hours" IS NOT NULL)
);
--> statement-breakpoint
CREATE TABLE "scheduling_shares" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"link_id" uuid NOT NULL,
	"token" text NOT NULL,
	"deal_id" uuid,
	"person_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "scheduling_shares_token_unique" UNIQUE("token")
);
--> statement-breakpoint
ALTER TABLE "scheduling_bookings" ADD CONSTRAINT "scheduling_bookings_link_id_scheduling_links_id_fk" FOREIGN KEY ("link_id") REFERENCES "public"."scheduling_links"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scheduling_bookings" ADD CONSTRAINT "scheduling_bookings_share_id_scheduling_shares_id_fk" FOREIGN KEY ("share_id") REFERENCES "public"."scheduling_shares"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scheduling_bookings" ADD CONSTRAINT "scheduling_bookings_host_id_users_id_fk" FOREIGN KEY ("host_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scheduling_bookings" ADD CONSTRAINT "scheduling_bookings_activity_id_activities_id_fk" FOREIGN KEY ("activity_id") REFERENCES "public"."activities"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scheduling_links" ADD CONSTRAINT "scheduling_links_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scheduling_links" ADD CONSTRAINT "scheduling_links_activity_type_id_activity_types_id_fk" FOREIGN KEY ("activity_type_id") REFERENCES "public"."activity_types"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scheduling_shares" ADD CONSTRAINT "scheduling_shares_link_id_scheduling_links_id_fk" FOREIGN KEY ("link_id") REFERENCES "public"."scheduling_links"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scheduling_shares" ADD CONSTRAINT "scheduling_shares_deal_id_deals_id_fk" FOREIGN KEY ("deal_id") REFERENCES "public"."deals"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scheduling_shares" ADD CONSTRAINT "scheduling_shares_person_id_persons_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."persons"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "scheduling_bookings_link_idx" ON "scheduling_bookings" USING btree ("link_id");--> statement-breakpoint
CREATE INDEX "scheduling_bookings_host_idx" ON "scheduling_bookings" USING btree ("host_id");--> statement-breakpoint
CREATE INDEX "scheduling_bookings_invitee_email_idx" ON "scheduling_bookings" USING btree ("invitee_email");--> statement-breakpoint
CREATE INDEX "scheduling_links_owner_idx" ON "scheduling_links" USING btree ("owner_id");--> statement-breakpoint
CREATE INDEX "scheduling_shares_link_idx" ON "scheduling_shares" USING btree ("link_id");--> statement-breakpoint
CREATE INDEX "scheduling_shares_deal_idx" ON "scheduling_shares" USING btree ("deal_id");--> statement-breakpoint
CREATE INDEX "scheduling_shares_person_idx" ON "scheduling_shares" USING btree ("person_id");