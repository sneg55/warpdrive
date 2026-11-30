"use client";

import { skipToken } from "@tanstack/react-query";
import { trpc } from "@/lib/trpc-client";
import type { DealXConversation } from "./dealTypes";
import { useXDmsEnabled } from "./XDmsEnabledProvider";

const NONE: DealXConversation[] = [];

export function useDealXConversations(dealId: string): {
  enabled: boolean;
  conversations: DealXConversation[];
  status: "pending" | "error" | "success";
} {
  const enabled = useXDmsEnabled();
  const query = trpc.xDms.dealConversations.useQuery(enabled ? { dealId } : skipToken);
  return { enabled, conversations: query.data ?? NONE, status: query.status };
}
