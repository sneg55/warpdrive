import { and, eq, sql } from "drizzle-orm";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import type { Db } from "@/db/client";
import { schedulingBookings } from "@/db/schema";
import type { SchedulingLink } from "@/db/schema/scheduling";
import type { DbOrTx } from "@/server/realtime/channelVersions";
import { err, ok, type Result } from "@/types/result";
import { googleBusy } from "./google/busy";
import type { ResolveCalendar } from "./google/client";
import { linkUnavailable } from "./publicLink";
import {
  bookableWindow,
  generateSlots,
  type Interval,
  intersect,
  slotRuleOf,
  subtractInterval,
} from "./slots";
import { warpdriveBusy } from "./warpdriveBusy";

const MS_PER_MINUTE = 60_000;
const BLOCK_MS = 28 * 86_400_000;

export interface SchedulingDeps {
  resolveCalendar: ResolveCalendar;
  now: () => Date;
  wait?: (ms: number, signal: AbortSignal) => Promise<void>;
}

interface SlotRequest {
  link: SchedulingLink;
  hostId: string;
  range: Interval;
  durationMinutes: number;
}

type Own = { activityId: string; interval: Interval } | null;

export function busyWindow({ link, range, durationMinutes }: SlotRequest): Interval {
  const rule = slotRuleOf(link);
  const before = rule.kind === "general" ? rule.bufferBeforeMinutes : 0;
  const after = rule.kind === "general" ? rule.bufferAfterMinutes : 0;
  return {
    start: new Date(range.start.getTime() - before * MS_PER_MINUTE),
    end: new Date(range.end.getTime() + (durationMinutes + after) * MS_PER_MINUTE),
  };
}

function cacheBlocks({ start, end }: Interval): Interval[] {
  const blocks: Interval[] = [];
  for (let at = Math.floor(start.getTime() / BLOCK_MS) * BLOCK_MS; at < end.getTime(); ) {
    const next = at + BLOCK_MS;
    blocks.push({ start: new Date(at), end: new Date(next) });
    at = next;
  }
  return blocks;
}

export async function googleTimes(
  deps: SchedulingDeps,
  a: SlotRequest & { own: Own; fresh: boolean },
  signal: AbortSignal,
): Promise<Result<Interval[], AppError>> {
  const window = busyWindow(a);
  const busy: Interval[] = [];
  for (const range of a.fresh ? [window] : cacheBlocks(window)) {
    const query = { hostId: a.hostId, range, fresh: a.fresh };
    const answer = await googleBusy(deps.resolveCalendar, query, signal);
    if (!answer.ok) {
      console.error("calendar check failed", { id: answer.error.id, hostId: a.hostId });
      return linkUnavailable();
    }
    busy.push(...answer.value);
  }
  return ok(a.own === null ? busy : subtractInterval(busy, a.own.interval));
}

export async function slotsAgainst(
  tx: DbOrTx,
  a: SlotRequest & { google: Interval[]; now: Date; excludeActivityId: string | null },
  signal: AbortSignal,
): Promise<Date[]> {
  const warpdrive = await warpdriveBusy(
    tx,
    { hostId: a.hostId, range: busyWindow(a), excludeActivityId: a.excludeActivityId },
    signal,
  );
  return generateSlots({
    rule: slotRuleOf(a.link),
    durationMinutes: a.durationMinutes,
    busy: [...warpdrive, ...a.google],
    now: a.now,
    range: a.range,
  });
}

export async function isLinkClosed(
  db: DbOrTx,
  link: SchedulingLink,
  signal: AbortSignal,
): Promise<boolean> {
  if (link.kind !== "specific") return false;
  signal.throwIfAborted();
  const [active] = await db
    .select({ id: schedulingBookings.id })
    .from(schedulingBookings)
    .where(and(eq(schedulingBookings.linkId, link.id), eq(schedulingBookings.status, "booked")))
    .limit(1);
  signal.throwIfAborted();
  return active !== undefined;
}

export function linkClosed() {
  return err(new AppError(ERROR_IDS.SCHED_LINK_CLOSED, "link is already booked"));
}

export async function offeredSlots(
  db: Db,
  deps: SchedulingDeps,
  a: SlotRequest & { own: Own; fresh: boolean },
  signal: AbortSignal,
): Promise<Result<Date[], AppError>> {
  if (a.own === null && (await isLinkClosed(db, a.link, signal))) return linkClosed();
  const now = deps.now();
  const range = intersect(bookableWindow(slotRuleOf(a.link), now), a.range);
  if (range === null) return ok([]);
  const wanted = { ...a, range };
  const google = await googleTimes(deps, wanted, signal);
  if (!google.ok) return google;
  const excludeActivityId = a.own?.activityId ?? null;
  const against = { ...wanted, google: google.value, now, excludeActivityId };
  return ok(await slotsAgainst(db, against, signal));
}

export async function lockHost(tx: DbOrTx, hostId: string): Promise<void> {
  await tx.execute(
    sql`SELECT pg_advisory_xact_lock(hashtext('scheduling.host'), hashtext(${hostId}))`,
  );
}
