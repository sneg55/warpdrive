import { AppError, ERROR_IDS } from "@/constants/errorIds";
import type { Db } from "@/db/client";
import { makeRefresh } from "@/features/email/gmailRefresh";
import { ensureAccessToken } from "@/features/email/tokens";
import { err, ok } from "@/types/result";
import { createGoogleCalendarClient, type ResolveCalendar } from "./client";
import { readCalendarConnection } from "./connect";
import { calendarUnavailable } from "./failures";

function refreshWithin(signal: AbortSignal) {
  const refresh = makeRefresh(signal);
  return async (refreshToken: string) => {
    try {
      return await refresh(refreshToken);
    } catch {
      signal.throwIfAborted();
      return err(new AppError(ERROR_IDS.GMAIL_API_EXHAUSTED, "token refresh failed"));
    }
  };
}

export function resolveCalendarVia(db: Db): ResolveCalendar {
  return async (hostId, signal) => {
    const connection = await readCalendarConnection(db, hostId, signal);
    if (connection.state !== "ready") {
      return err(new AppError(ERROR_IDS.SCHED_CALENDAR_NOT_CONNECTED, "calendar is not connected"));
    }
    const token = await ensureAccessToken(db, {
      accountId: connection.accountId,
      deps: { refresh: refreshWithin(signal) },
    });
    signal.throwIfAborted();
    if (token.ok) return ok(createGoogleCalendarClient(token.value.token));
    return token.error.id === ERROR_IDS.GMAIL_API_EXHAUSTED ? err(calendarUnavailable()) : token;
  };
}
