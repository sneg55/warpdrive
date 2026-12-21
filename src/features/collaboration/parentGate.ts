import type { AppError } from "@/constants/errorIds";
import type { Db } from "@/db/client";
import { assertReferenceVisible } from "@/features/permissions/referenceCheck";
import type { AuthUser } from "@/features/permissions/types";
import type { EntityType } from "@/types/entityRef";
import type { Result } from "@/types/result";

export function toRefActor(actor: AuthUser): {
  userId: string;
  isActive: boolean;
  sessionLive: boolean;
  isAdmin: boolean;
  visibilityGroupIds: string[];
  managedUserIds?: string[];
} {
  return {
    userId: actor.id,
    isActive: actor.isActive,
    sessionLive: true,
    isAdmin: actor.type === "admin",
    visibilityGroupIds: Array.from(actor.groupIds),
    managedUserIds: Array.from(actor.managedUserIds ?? []),
  };
}

export async function gateParent(
  db: Db,
  actor: AuthUser,
  entityType: EntityType,
  entityId: string,
  signal: AbortSignal,
): Promise<Result<void, AppError>> {
  return assertReferenceVisible(db, toRefActor(actor), { kind: entityType, id: entityId }, signal);
}
