import { pgEnum, pgTable, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";
import { IMAP_FOLDER_ROLE } from "@/constants/email";
import { emailAccounts } from "./emailAccounts";

export const imapFolderRole = pgEnum("imap_folder_role", IMAP_FOLDER_ROLE);

export const emailAccountFolderState = pgTable(
  "email_account_folder_state",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    accountId: uuid("account_id")
      .notNull()
      .references(() => emailAccounts.id, { onDelete: "cascade" }),
    folder: text("folder").notNull(),
    role: imapFolderRole("role"),
    uidvalidity: text("uidvalidity").notNull(),
    lastUid: text("last_uid").notNull(),
    lastModseq: text("last_modseq"),
    lastSyncedAt: timestamp("last_synced_at", { withTimezone: true }),
  },
  (t) => [unique("uq_folder_state_acct_folder").on(t.accountId, t.folder)],
);

export type EmailAccountFolderState = typeof emailAccountFolderState.$inferSelect;
export type NewEmailAccountFolderState = typeof emailAccountFolderState.$inferInsert;
