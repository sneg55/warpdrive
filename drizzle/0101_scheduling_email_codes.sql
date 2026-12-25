CREATE TABLE "scheduling_email_codes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"sequence" bigserial NOT NULL,
	"link_id" uuid NOT NULL,
	"email" "citext" NOT NULL,
	"mailbox" "citext" NOT NULL,
	"code_hash" text NOT NULL,
	"wrong_guesses" integer DEFAULT 0 NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"used_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "scheduling_links" ADD COLUMN "requires_email_code" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "scheduling_email_codes" ADD CONSTRAINT "scheduling_email_codes_link_id_scheduling_links_id_fk" FOREIGN KEY ("link_id") REFERENCES "public"."scheduling_links"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "scheduling_email_codes_link_email_idx" ON "scheduling_email_codes" USING btree ("link_id","email");--> statement-breakpoint
CREATE INDEX "scheduling_email_codes_mailbox_idx" ON "scheduling_email_codes" USING btree ("mailbox");