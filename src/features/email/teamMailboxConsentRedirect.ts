import type { ErrorId } from "@/constants/errorIds";
import { readCsrfToken } from "@/utils/csrfCookie";
import { connectTeamMailboxStart } from "./teamMailboxActions";

export async function redirectToTeamMailboxConsent(input: {
  backfillDays: number;
  loginHint?: string;
  reconnectAccountId?: string;
}): Promise<ErrorId | null> {
  const result = await connectTeamMailboxStart(input, readCsrfToken());
  if (!result.ok) return result.error.id;
  window.location.assign(result.value.url);
  return null;
}
