ALTER TABLE "email_accounts" ADD COLUMN "reconnected_at" timestamp with time zone;--> statement-breakpoint
UPDATE "email_accounts" SET "reconnected_at" = "updated_at" WHERE "reconnected_at" IS NULL;
