import type { Db } from "@/db/client";
import type { ExtensionNotificationKind, ExtensionNotificationPayload } from "./extension";
import { deliver } from "./wire";

export async function notifyExtension(
  db: Db,
  args: {
    recipientId: string;
    kind: ExtensionNotificationKind;
    title: string;
    href: string;
    entityType: string | null;
    entityId: string | null;
    actorId: string | null;
    signal: AbortSignal;
  },
): Promise<void> {
  const { recipientId, kind, title, href, entityType, entityId, actorId, signal } = args;
  const payload: ExtensionNotificationPayload = { kind, title, href };
  await deliver(
    db,
    { recipientId, type: "extension", entityType, entityId, actorId, payload },
    signal,
  );
}
