import type { AppError } from "@/constants/errorIds";
import type { Db } from "@/db/client";
import type { Deal } from "@/db/schema/deals";
import type { DbOrTx } from "@/server/realtime/channelVersions";
import type { Result } from "@/types/result";

export type DealWonOrigin = "user" | "import" | "extension";

export interface DealWonEvent {
  deal: Deal;
  previousStatus: Deal["status"];
  actorId: string;
  origin: DealWonOrigin;
}

export interface DealOwnerChangedEvent {
  deal: Deal;
  previousOwnerId: string;
  actorId: string;
}

export interface DealMergeEvent {
  targetDealId: string;
  sourceDealId: string;
  actorId: string;
}

type TransactionHook<Event> = (
  tx: DbOrTx,
  event: Event,
  signal: AbortSignal,
) => Promise<Result<void, AppError>>;

export interface DealHooks {
  won?: TransactionHook<DealWonEvent>;
  afterWon?: (db: Db, event: DealWonEvent, signal: AbortSignal) => Promise<void>;
  ownerChanged?: TransactionHook<DealOwnerChangedEvent>;
  beforeMerge?: TransactionHook<DealMergeEvent>;
  merged?: TransactionHook<DealMergeEvent>;
}
