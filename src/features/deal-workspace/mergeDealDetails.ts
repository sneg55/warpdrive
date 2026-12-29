import type { Deal } from "@/db/schema/deals";
import { contactIdAfterMerge, fillBlanks, sharedDetails } from "@/features/contacts/mergeDetails";
import type { PermSetUser } from "@/features/permissions/effective";
import type { Tx } from "./mergeReparent";

function sourceAfterMerge(kept: Deal, merged: Deal) {
  const otherChannel = Boolean(kept.sourceChannel) && kept.sourceChannel !== merged.sourceChannel;
  const hasSourceId = Boolean(kept.sourceChannelId);
  const { sourceChannel, sourceChannelId } = otherChannel || hasSourceId ? kept : merged;
  return { sourceChannel, sourceChannelId };
}

function forecast({ value, expectedCloseDate }: Deal) {
  return { value, expectedCloseDate };
}

export async function dealDetailsAfterMerge(
  tx: Tx,
  actor: PermSetUser,
  kept: Deal,
  merged: Deal,
  signal: AbortSignal,
) {
  const personIds = { kept: kept.personId, merged: merged.personId };
  const orgIds = { kept: kept.orgId, merged: merged.orgId };
  return {
    ...fillBlanks(forecast(kept), forecast(merged)),
    ...sourceAfterMerge(kept, merged),
    personId: await contactIdAfterMerge(tx, actor, "person", personIds, signal),
    orgId: await contactIdAfterMerge(tx, actor, "organization", orgIds, signal),
    ...sharedDetails(kept, merged),
  };
}
