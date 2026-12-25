import { and, eq, isNull } from "drizzle-orm";
import { dealParticipants, deals, organizations, persons } from "@/db/schema";
import { findPersonsByEmail } from "@/features/contacts/personsRepo";
import type { PermSetUser } from "@/features/permissions/effective";
import { assertReferenceVisible, visibilitySessionOf } from "@/features/permissions/referenceCheck";
import type { DbOrTx } from "@/server/realtime/channelVersions";
import type { EntityRef } from "@/types/entityRef";

interface SharedDeal {
  id: string;
  orgId: string | null;
  peopleIds: Set<string>;
}

interface MatchedPerson {
  id: string;
  orgId: string | null;
}

async function isVisible(
  tx: DbOrTx,
  host: PermSetUser,
  ref: EntityRef,
  signal: AbortSignal,
): Promise<boolean> {
  const checked = await assertReferenceVisible(tx, visibilitySessionOf(host), ref, signal);
  return checked.ok;
}

async function sharedDeal(
  tx: DbOrTx,
  host: PermSetUser,
  dealId: string | null,
  signal: AbortSignal,
): Promise<SharedDeal | null> {
  if (dealId === null || !(await isVisible(tx, host, { kind: "deal", id: dealId }, signal))) {
    return null;
  }
  const [deal] = await tx
    .select({ orgId: deals.orgId, personId: deals.personId, archivedAt: deals.archivedAt })
    .from(deals)
    .where(and(eq(deals.id, dealId), isNull(deals.deletedAt)))
    .for("no key update");
  signal.throwIfAborted();
  if (deal === undefined || deal.archivedAt !== null) return null;
  const participants = await tx
    .select({ personId: dealParticipants.personId })
    .from(dealParticipants)
    .where(eq(dealParticipants.dealId, dealId));
  signal.throwIfAborted();
  const peopleIds = new Set(participants.map((p) => p.personId));
  if (deal.personId !== null) peopleIds.add(deal.personId);
  return { id: dealId, orgId: deal.orgId, peopleIds };
}

async function sharedPerson(
  tx: DbOrTx,
  host: PermSetUser,
  personId: string | null,
  signal: AbortSignal,
): Promise<MatchedPerson | null> {
  if (personId === null || !(await isVisible(tx, host, { kind: "person", id: personId }, signal))) {
    return null;
  }
  const [row] = await tx
    .select({ id: persons.id, orgId: persons.orgId })
    .from(persons)
    .where(eq(persons.id, personId));
  signal.throwIfAborted();
  return row ?? null;
}

async function firstVisibleOrg(
  tx: DbOrTx,
  host: PermSetUser,
  candidates: (string | null | undefined)[],
  signal: AbortSignal,
): Promise<string | null> {
  for (const id of candidates) {
    if (typeof id !== "string") continue;
    const [live] = await tx
      .select({ deletedAt: organizations.deletedAt })
      .from(organizations)
      .where(eq(organizations.id, id));
    signal.throwIfAborted();
    if (live?.deletedAt !== null) continue;
    if (await isVisible(tx, host, { kind: "organization", id }, signal)) return id;
  }
  return null;
}

export async function resolveBookingRecords(
  tx: DbOrTx,
  host: PermSetUser,
  a: { email: string; dealId: string | null; personId: string | null },
  signal: AbortSignal,
): Promise<{ dealId: string | null; personId: string | null; orgId: string | null }> {
  const deal = await sharedDeal(tx, host, a.dealId, signal);
  const actor = { ...host, primaryVisibilityGroupId: null };
  const matches = await findPersonsByEmail(tx, actor, a.email, signal);
  const person =
    matches.find((match) => deal?.peopleIds.has(match.id) === true) ??
    matches[0] ??
    (await sharedPerson(tx, host, a.personId, signal));
  const orgId = await firstVisibleOrg(tx, host, [person?.orgId, deal?.orgId], signal);
  return { dealId: deal?.id ?? null, personId: person?.id ?? null, orgId };
}
