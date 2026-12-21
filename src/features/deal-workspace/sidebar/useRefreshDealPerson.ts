"use client";
import { useRouter } from "next/navigation";
import { trpc } from "@/lib/trpc-client";

export function useRefreshDealPerson(dealId: string): () => Promise<void> {
  const router = useRouter();
  const utils = trpc.useUtils();
  return async () => {
    await Promise.all([
      utils.deal.participants.invalidate({ dealId }),
      utils.collaboration.listChangeLog.invalidate({ entityType: "deal", entityId: dealId }),
      utils.contacts.dealsForPerson.invalidate(),
      utils.contacts.personOptions.invalidate(),
      utils.intercom.list.invalidate(),
      utils.brevo.list.invalidate(),
      utils.xDms.dealConversations.invalidate({ dealId }),
    ]);
    router.refresh();
  };
}
