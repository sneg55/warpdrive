import { AppError, ERROR_IDS } from "@/constants/errorIds";
import { GOOGLE_TOKEN_TIMEOUT_MS } from "@/constants/scheduling";
import type { Db } from "@/db/client";
import { makeRefresh } from "@/features/email/gmailRefresh";
import { type AccessToken, ensureAccessToken } from "@/features/email/tokens";
import { untilAborted } from "@/lib/untilAborted";
import { err, ok, type Result } from "@/types/result";
import { createGoogleCalendarClient, type ResolveCalendar } from "./client";
import { readCalendarConnection } from "./connect";
import { calendarUnavailable } from "./failures";

type Token = Result<AccessToken, AppError>;

interface SharedRefresh {
  token: Promise<Token>;
  stop: AbortController;
  waiting: number;
}

const refreshing = new Map<string, SharedRefresh>();

function refreshWithin(signal: AbortSignal) {
  const refresh = makeRefresh(signal);
  return async (refreshToken: string) => {
    try {
      return await refresh(refreshToken);
    } catch {
      return err(new AppError(ERROR_IDS.GMAIL_API_EXHAUSTED, "token refresh failed"));
    }
  };
}

function startRefresh(db: Db, accountId: string): SharedRefresh {
  const stop = new AbortController();
  const within = AbortSignal.any([stop.signal, AbortSignal.timeout(GOOGLE_TOKEN_TIMEOUT_MS)]);
  const token = ensureAccessToken(db, { accountId, deps: { refresh: refreshWithin(within) } });
  const shared = { token, stop, waiting: 0 };
  refreshing.set(accountId, shared);
  return shared;
}

async function sharedToken(db: Db, accountId: string, signal: AbortSignal): Promise<Token> {
  signal.throwIfAborted();
  const shared = refreshing.get(accountId) ?? startRefresh(db, accountId);
  shared.waiting += 1;
  try {
    return await untilAborted(shared.token, signal);
  } finally {
    shared.waiting -= 1;
    if (shared.waiting === 0) {
      refreshing.delete(accountId);
      shared.stop.abort();
    }
  }
}

export function resolveCalendarVia(db: Db): ResolveCalendar {
  return async (hostId, signal) => {
    const connection = await readCalendarConnection(db, hostId, signal);
    if (connection.state !== "ready") {
      return err(new AppError(ERROR_IDS.SCHED_CALENDAR_NOT_CONNECTED, "calendar is not connected"));
    }
    const token = await sharedToken(db, connection.accountId, signal);
    signal.throwIfAborted();
    if (token.ok) return ok(createGoogleCalendarClient(token.value.token));
    return token.error.id === ERROR_IDS.GMAIL_API_EXHAUSTED ? err(calendarUnavailable()) : token;
  };
}
