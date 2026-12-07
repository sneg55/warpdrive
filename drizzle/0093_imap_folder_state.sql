CREATE TYPE "imap_folder_role" AS ENUM ('inbox', 'sent', 'trash');
--> statement-breakpoint
CREATE TABLE "email_account_folder_state" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_id" uuid NOT NULL,
	"folder" text NOT NULL,
	"role" "imap_folder_role",
	"uidvalidity" text NOT NULL,
	"last_uid" text NOT NULL,
	"last_modseq" text,
	"last_synced_at" timestamp with time zone,
	CONSTRAINT "uq_folder_state_acct_folder" UNIQUE("account_id","folder")
);
--> statement-breakpoint
ALTER TABLE "email_account_folder_state" ADD CONSTRAINT "email_account_folder_state_account_id_email_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."email_accounts"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "email_messages" ADD COLUMN "provider_folder" text;
--> statement-breakpoint
ALTER TABLE "email_messages" ADD COLUMN "provider_uid" bigint;
--> statement-breakpoint
CREATE INDEX "email_messages_acct_folder_uid_idx" ON "email_messages" USING btree ("account_id","provider_folder","provider_uid");
--> statement-breakpoint
ALTER TABLE "email_accounts" ADD COLUMN "provider_capabilities" jsonb;
--> statement-breakpoint
ALTER TABLE "email_accounts" ADD CONSTRAINT "email_account_connected_requires_credentials" CHECK (provider = 'gmail' OR status = 'disconnected' OR (provider_base_url IS NOT NULL AND provider_credentials_enc IS NOT NULL));
