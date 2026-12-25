import type { AppError } from "@/constants/errorIds";
import type { Db } from "@/db/client";
import type { PermSetUser } from "@/features/permissions/effective";
import { assertReferenceVisible, visibilitySessionOf } from "@/features/permissions/referenceCheck";
import { ok, type Result } from "@/types/result";
import { findOwnedLink } from "./linksRepo";
import { type ShareTarget, urlOfShare } from "./shareTokens";

async function assertTargetVisible(
  db: Db,
  actor: PermSetUser,
  target: ShareTarget,
  signal: AbortSignal,
): Promise<Result<void, AppError>> {
  const session = visibilitySessionOf(actor);
  const refs = [
    { kind: "deal", id: target.dealId },
    { kind: "person", id: target.personId },
  ] as const;
  for (const { kind, id } of refs) {
    if (id === null) continue;
    const visible = await assertReferenceVisible(db, session, { kind, id }, signal);
    if (!visible.ok) return visible;
  }
  return ok(undefined);
}

export async function visiblePartOf(
  db: Db,
  actor: PermSetUser,
  target: ShareTarget,
  signal: AbortSignal,
): Promise<ShareTarget> {
  const alone = { linkId: target.linkId, dealId: null, personId: null };
  const deal = await assertTargetVisible(db, actor, { ...alone, dealId: target.dealId }, signal);
  const person = await assertTargetVisible(
    db,
    actor,
    { ...alone, personId: target.personId },
    signal,
  );
  return {
    linkId: target.linkId,
    dealId: deal.ok ? target.dealId : null,
    personId: person.ok ? target.personId : null,
  };
}

export async function shareLink(
  db: Db,
  actor: PermSetUser,
  a: ShareTarget,
  signal: AbortSignal,
): Promise<Result<{ url: string }, AppError>> {
  const link = await findOwnedLink(db, actor.id, a.linkId, signal);
  if (!link.ok) return link;
  const visible = await assertTargetVisible(db, actor, a, signal);
  if (!visible.ok) return visible;
  return ok({ url: await urlOfShare(db, a, signal) });
}
