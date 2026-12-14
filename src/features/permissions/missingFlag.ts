import type { PermissionFlagKey } from "@/constants/permissionFlags";
import {
  type Action,
  anyVariant,
  isOwnershipScoped,
  isRecordScoped,
  isTeamScoped,
  ownVariant,
  teamVariant,
} from "./actions-meta";
import { can } from "./can";
import { canSee } from "./canSee";
import type { PermSetUser } from "./effective";
import { managesOwner, type VisibleRecord } from "./types";

export function missingFlag(
  user: PermSetUser,
  action: Action,
  record?: VisibleRecord,
): PermissionFlagKey | null {
  if (!user.isActive || can(user, action, record)) return null;
  if (isRecordScoped(action)) {
    if (record === undefined || !canSee(user, record)) return null;
  }
  if (!isOwnershipScoped(action)) {
    return action === "activity.complete" ? null : action;
  }
  if (record?.ownerId === user.id) return ownVariant(action);
  if (isTeamScoped(action) && record !== undefined && managesOwner(user, record.ownerId)) {
    return teamVariant(action);
  }
  return anyVariant(action);
}
