import { and, eq, ne } from "drizzle-orm";
import type { NotificationType } from "@/constants/notificationTypes";
import type { Db } from "@/db/client";
import { dealFollowers, deals } from "@/db/schema";
import type { CreateNotificationInput } from "@/types/notification";
import { enqueueEmailNotification } from "./emailDispatch";
import { messageReaders } from "./messageReaders";
import { createNotification, fanOut } from "./produce";

export async function deliver(
  db: Db,
  input: CreateNotificationInput,
  signal: AbortSignal,
): Promise<void> {
  const r = await createNotification(db, input, signal);
  if (!r.ok) {
    console.warn("notification produce failed", {
      error: r.error.id,
      recipientId: input.recipientId,
    });
    return;
  }
  if ("suppressed" in r.value) return;
  await enqueueEmailNotification(db, r.value.notificationId, input.recipientId, input.type, signal);
}

async function followerIds(
  db: Db,
  dealId: string,
  excludeId: string | null,
  signal: AbortSignal,
): Promise<string[]> {
  signal.throwIfAborted();
  const rows =
    excludeId !== null
      ? await db
          .select({ userId: dealFollowers.userId })
          .from(dealFollowers)
          .where(and(eq(dealFollowers.dealId, dealId), ne(dealFollowers.userId, excludeId)))
      : await db
          .select({ userId: dealFollowers.userId })
          .from(dealFollowers)
          .where(eq(dealFollowers.dealId, dealId));
  signal.throwIfAborted();
  return rows.map((r) => r.userId);
}

export async function notifyActivityAssigned(
  db: Db,
  args: {
    activityId: string;
    assigneeId: string;
    actorId: string;
    entityType: string | null;
    entityId: string | null;
    subject: string;
    signal: AbortSignal;
  },
): Promise<void> {
  if (args.assigneeId === args.actorId) return;
  await deliver(
    db,
    {
      recipientId: args.assigneeId,
      type: "activity_assigned" satisfies NotificationType,
      entityType: args.entityType,
      entityId: args.entityId,
      actorId: args.actorId,
      payload: { activityId: args.activityId, subject: args.subject },
    },
    args.signal,
  );
}

export async function notifyActivityReminder(
  db: Db,
  args: {
    activityId: string;
    assigneeId: string;
    entityType: string | null;
    entityId: string | null;
    subject: string;
    dueAt: string | null;
    signal: AbortSignal;
  },
): Promise<void> {
  await deliver(
    db,
    {
      recipientId: args.assigneeId,
      type: "activity_reminder" satisfies NotificationType,
      entityType: args.entityType,
      entityId: args.entityId,
      actorId: null,
      payload: { activityId: args.activityId, subject: args.subject, dueAt: args.dueAt },
    },
    args.signal,
  );
}

export async function notifyDealFollowedUpdate(
  db: Db,
  args: {
    dealId: string;
    actorId: string;
    changeSummary: string;
    signal: AbortSignal;
  },
): Promise<void> {
  const ids = await followerIds(db, args.dealId, args.actorId, args.signal);
  if (ids.length === 0) return;

  const results = await fanOut(
    db,
    ids.map((id) => ({
      recipientId: id,
      type: "deal_followed_update" satisfies NotificationType,
      entityType: "deal",
      entityId: args.dealId,
      actorId: args.actorId,
      payload: { changeSummary: args.changeSummary },
    })),
    args.signal,
  );

  for (let i = 0; i < ids.length; i++) {
    const r = results[i];
    const recipientId = ids[i];
    if (r === undefined || recipientId === undefined) continue;
    if (!r.ok || "suppressed" in r.value) continue;
    await enqueueEmailNotification(
      db,
      r.value.notificationId,
      recipientId,
      "deal_followed_update",
      args.signal,
    );
  }
}

export async function notifyDealWonLost(
  db: Db,
  args: {
    dealId: string;
    status: "won" | "lost";
    actorId: string;
    signal: AbortSignal;
  },
): Promise<void> {
  args.signal.throwIfAborted();

  const [dealRow] = await db
    .select({ ownerId: deals.ownerId })
    .from(deals)
    .where(eq(deals.id, args.dealId));
  args.signal.throwIfAborted();

  if (dealRow === undefined) return;

  const fIds = await followerIds(db, args.dealId, args.actorId, args.signal);

  const seen = new Set<string>(fIds);
  const allIds: string[] = [...fIds];
  if (dealRow.ownerId !== args.actorId && !seen.has(dealRow.ownerId)) {
    allIds.push(dealRow.ownerId);
  }

  if (allIds.length === 0) return;

  const type = (args.status === "won" ? "deal_won" : "deal_lost") satisfies NotificationType;

  const results = await fanOut(
    db,
    allIds.map((id) => ({
      recipientId: id,
      type,
      entityType: "deal",
      entityId: args.dealId,
      actorId: args.actorId,
      payload: { status: args.status },
    })),
    args.signal,
  );

  for (let i = 0; i < allIds.length; i++) {
    const r = results[i];
    const recipientId = allIds[i];
    if (r === undefined || recipientId === undefined) continue;
    if (!r.ok || "suppressed" in r.value) continue;
    await enqueueEmailNotification(db, r.value.notificationId, recipientId, type, args.signal);
  }
}

export async function notifyDealEmailReceived(
  db: Db,
  args: {
    dealId: string;
    threadId: string;
    messageId: string;
    subject: string | null;
    fromEmail: string;
    signal: AbortSignal;
  },
): Promise<void> {
  args.signal.throwIfAborted();

  const [dealRow] = await db
    .select({ ownerId: deals.ownerId })
    .from(deals)
    .where(eq(deals.id, args.dealId));
  args.signal.throwIfAborted();
  if (dealRow === undefined) return;

  const fIds = await followerIds(db, args.dealId, null, args.signal);
  const interested = fIds.includes(dealRow.ownerId) ? fIds : [...fIds, dealRow.ownerId];
  const ids = await messageReaders(db, interested, args.messageId, args.signal);

  const type = "deal_email_received" satisfies NotificationType;
  const results = await fanOut(
    db,
    ids.map((id) => ({
      recipientId: id,
      type,
      entityType: "deal",
      entityId: args.dealId,
      actorId: null,
      payload: {
        threadId: args.threadId,
        messageId: args.messageId,
        subject: args.subject,
        fromEmail: args.fromEmail,
      },
    })),
    args.signal,
  );

  for (let i = 0; i < ids.length; i++) {
    const r = results[i];
    const recipientId = ids[i];
    if (r === undefined || recipientId === undefined) continue;
    if (!r.ok || "suppressed" in r.value) continue;
    await enqueueEmailNotification(db, r.value.notificationId, recipientId, type, args.signal);
  }
}

export async function notifyEmailEvent(
  db: Db,
  args: {
    kind: "email_open" | "email_click";
    mailboxOwnerId: string;
    threadId: string;
    messageId: string;
    eventId: string;
    signal: AbortSignal;
  },
): Promise<void> {
  await deliver(
    db,
    {
      recipientId: args.mailboxOwnerId,
      type: args.kind satisfies NotificationType,
      entityType: "email_message",
      entityId: args.messageId,
      actorId: null,
      payload: { threadId: args.threadId, eventId: args.eventId },
    },
    args.signal,
  );
}
