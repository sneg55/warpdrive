import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";
import { env } from "@/config/env";
import { SHARE_CODE_CHARS } from "@/constants/scheduling";
import { schedulingLinks, schedulingShares, users } from "@/db/schema";
import type { DbOrTx } from "@/server/realtime/channelVersions";
import { type BookingAddress, bookingPath } from "./bookingAddress";
import { newShareCode } from "./token";

export interface ShareTarget {
  linkId: string;
  dealId: string | null;
  personId: string | null;
}

const oldestFirst = [asc(schedulingShares.createdAt), asc(schedulingShares.id)] as const;

export const plainShareOf = (linkId: string): ShareTarget => ({
  linkId,
  dealId: null,
  personId: null,
});

const hasCode = sql`length(${schedulingShares.token}) = ${SHARE_CODE_CHARS}`;
const addressNames = { hostName: users.name, meetingName: schedulingLinks.meetingName };

function bookingUrl(address: BookingAddress): string {
  return `${env.BASE_URL}${bookingPath(address)}`;
}

export async function insertShare(
  db: DbOrTx,
  target: ShareTarget,
  signal: AbortSignal,
): Promise<string> {
  const code = newShareCode();
  await db.insert(schedulingShares).values({ ...target, token: code });
  signal.throwIfAborted();
  const [names] = await db
    .select(addressNames)
    .from(schedulingLinks)
    .innerJoin(users, eq(users.id, schedulingLinks.ownerId))
    .where(eq(schedulingLinks.id, target.linkId));
  signal.throwIfAborted();
  return bookingUrl({ hostName: "", meetingName: "", ...names, code });
}

export async function urlOfShare(
  db: DbOrTx,
  target: ShareTarget,
  signal: AbortSignal,
): Promise<string> {
  const { linkId, dealId, personId } = target;
  const [row] = await db
    .select({ ...addressNames, code: schedulingShares.token })
    .from(schedulingShares)
    .innerJoin(schedulingLinks, eq(schedulingLinks.id, schedulingShares.linkId))
    .innerJoin(users, eq(users.id, schedulingLinks.ownerId))
    .where(
      and(
        hasCode,
        eq(schedulingShares.linkId, linkId),
        dealId === null ? isNull(schedulingShares.dealId) : eq(schedulingShares.dealId, dealId),
        personId === null
          ? isNull(schedulingShares.personId)
          : eq(schedulingShares.personId, personId),
      ),
    )
    .orderBy(...oldestFirst)
    .limit(1);
  signal.throwIfAborted();
  return row === undefined ? insertShare(db, target, signal) : bookingUrl(row);
}

export async function storedPlainUrls(
  db: DbOrTx,
  linkIds: string[],
  signal: AbortSignal,
): Promise<ReadonlyMap<string, string>> {
  const rows = await db
    .selectDistinctOn([schedulingShares.linkId], {
      ...addressNames,
      linkId: schedulingShares.linkId,
      code: schedulingShares.token,
    })
    .from(schedulingShares)
    .innerJoin(schedulingLinks, eq(schedulingLinks.id, schedulingShares.linkId))
    .innerJoin(users, eq(users.id, schedulingLinks.ownerId))
    .where(
      and(
        hasCode,
        inArray(schedulingShares.linkId, linkIds),
        isNull(schedulingShares.dealId),
        isNull(schedulingShares.personId),
      ),
    )
    .orderBy(schedulingShares.linkId, ...oldestFirst);
  signal.throwIfAborted();
  return new Map(rows.map((row) => [row.linkId, bookingUrl(row)]));
}
