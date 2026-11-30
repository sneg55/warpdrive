import type { XMessageRow } from "./reads";

export interface DealXConversation {
  id: string;
  accountId: string;
  accountUsername: string;
  participantUsername: string | null;
  participantName: string | null;
  participantAvatarUrl: string | null;
  encrypted: boolean;
  snippet: string | null;
  lastMessageAt: string;
  messageCount: number;
  isMember: boolean;
  archived: boolean;
}

export interface DealXMessages {
  encrypted: boolean;
  messages: XMessageRow[];
}
