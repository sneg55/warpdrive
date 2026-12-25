import type { AppError } from "@/constants/errorIds";
import { untilAborted } from "@/lib/untilAborted";
import { err, ok, type Result } from "@/types/result";
import type { Interval } from "../slots";
import type { ResolveCalendar } from "./client";
import { calendarUnavailable } from "./failures";

const CACHE_TTL_MS = 60_000;
const CACHE_MAX_ENTRIES = 500;
const TIME_LIMIT_MS = 5_000;

interface BusyQuery {
  hostId: string;
  range: Interval;
  fresh: boolean;
}

async function askWithinLimit(
  resolve: ResolveCalendar,
  query: BusyQuery,
  signal: AbortSignal,
): Promise<Result<Interval[], AppError>> {
  signal.throwIfAborted();
  const limit = new AbortController();
  const timer = setTimeout(() => limit.abort(), TIME_LIMIT_MS);
  const bounded = AbortSignal.any([signal, limit.signal]);
  const ask = async () => {
    const calendar = await resolve(query.hostId, bounded);
    if (!calendar.ok) return calendar;
    bounded.throwIfAborted();
    return calendar.value.freeBusy(query.range, bounded);
  };
  try {
    return await untilAborted(ask(), bounded);
  } catch (error) {
    signal.throwIfAborted();
    if (!limit.signal.aborted) throw error;
    return err(calendarUnavailable());
  } finally {
    clearTimeout(timer);
  }
}

export function createGoogleBusy(options: { now?: () => number; maxEntries?: number } = {}) {
  const { now = Date.now, maxEntries = CACHE_MAX_ENTRIES } = options;
  const cache = new Map<string, { busy: Interval[]; expires: number }>();

  function remember(key: string, busy: Interval[]): void {
    cache.delete(key);
    cache.set(key, { busy, expires: now() + CACHE_TTL_MS });
    for (const oldest of cache.keys()) {
      if (cache.size <= maxEntries) break;
      cache.delete(oldest);
    }
  }

  return async function googleBusy(
    resolve: ResolveCalendar,
    query: BusyQuery,
    signal: AbortSignal,
  ): Promise<Result<Interval[], AppError>> {
    signal.throwIfAborted();
    const { hostId, range, fresh } = query;
    const key = `${hostId}|${range.start.toISOString()}|${range.end.toISOString()}`;
    const cached = cache.get(key);
    if (!fresh && cached !== undefined && cached.expires > now()) return ok([...cached.busy]);
    const answer = await askWithinLimit(resolve, query, signal);
    if (!answer.ok) return answer;
    remember(key, answer.value);
    return ok([...answer.value]);
  };
}

export const googleBusy = createGoogleBusy();
