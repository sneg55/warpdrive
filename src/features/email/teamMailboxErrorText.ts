import { actionErrorContent } from "@/components/shell/actionError";
import { ERROR_IDS } from "@/constants/errorIds";
import type { ClientError } from "@/types/actionResult";

const EXPLAINED = new Set<string>([
  ERROR_IDS.PERM_DENIED,
  ERROR_IDS.PERM_TEAM_MAILBOX_ADMIN_REQUIRED,
  ERROR_IDS.PERM_TEAM_MAILBOX_MEMBER_REQUIRED,
]);

export function teamMailboxErrorText(error: ClientError): string {
  return EXPLAINED.has(error.id) ? actionErrorContent(error).body : error.id;
}
