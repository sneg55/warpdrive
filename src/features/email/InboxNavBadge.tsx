"use client";
import { CountBadge } from "@/components/ui/CountBadge";
import { trpc } from "@/lib/trpc-client";
import { useInboxRealtime } from "./useInboxRealtime";

export function InboxNavBadge({ selfActorId }: { selfActorId: string }): React.ReactNode {
  useInboxRealtime({ selfActorId });
  const emailCount = trpc.email.inbox.unreadCount.useQuery().data ?? 0;
  const xEnabled = trpc.xDms.enabled.useQuery().data === true;
  const xCount = trpc.xDms.unreadCount.useQuery({}, { enabled: xEnabled }).data ?? 0;
  const count = emailCount + (xEnabled ? xCount : 0);
  if (count === 0) return null;
  return (
    <CountBadge role="status" aria-label={`${count} unread`}>
      {count}
    </CountBadge>
  );
}
