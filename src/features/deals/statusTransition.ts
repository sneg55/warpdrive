import type { deals } from "@/db/schema/deals";

export type DealPatch = Partial<typeof deals.$inferInsert>;

export type DealStatusState = Pick<typeof deals.$inferSelect, "status" | "wonTime" | "lostTime">;

export function applyStatusTransition(
  patch: DealPatch,
  status: "open" | "won" | "lost",
  lostReason: string | undefined,
  now: Date,
  current?: DealStatusState,
): void {
  patch.status = status;
  if (status === "won") {
    patch.wonTime = current?.status === "won" && current.wonTime !== null ? current.wonTime : now;
    patch.lostTime = null;
    patch.lostReason = null;
  } else if (status === "lost") {
    const alreadyLost = current?.status === "lost";
    patch.lostTime = alreadyLost && current.lostTime !== null ? current.lostTime : now;
    if (!alreadyLost || lostReason !== undefined) {
      patch.lostReason =
        lostReason !== undefined && lostReason.trim() !== "" ? lostReason.trim() : null;
    }
    patch.wonTime = null;
  } else {
    patch.wonTime = null;
    patch.lostTime = null;
    patch.lostReason = null;
  }
}
