ALTER TABLE "settings" ADD COLUMN "setup_marked_steps" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "settings" ADD COLUMN "setup_finished_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "settings" ADD COLUMN "setup_hidden_at" timestamp with time zone;--> statement-breakpoint
UPDATE "settings" SET "setup_finished_at" = now() WHERE "bootstrapped_at" IS NOT NULL;
