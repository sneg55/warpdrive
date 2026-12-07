import { CURRENT_USER_FILTER_FIELD, CURRENT_USER_FILTER_VALUE } from "@/constants/currentUser";
import { AppError, type ErrorId } from "@/constants/errorIds";

interface OwnerCondition {
  field: string;
  op: string;
  value?: unknown;
}

function isCurrentUserCondition(c: OwnerCondition): boolean {
  return (
    c.field === CURRENT_USER_FILTER_FIELD &&
    (c.op === "eq" || c.op === "neq") &&
    c.value === CURRENT_USER_FILTER_VALUE
  );
}

export function resolveCurrentUser<C extends OwnerCondition, D extends { conditions: C[] }>(
  def: D,
  currentUserId: string | undefined,
  errorId: ErrorId,
): D {
  if (!def.conditions.some(isCurrentUserCondition)) return def;
  if (currentUserId === undefined) {
    throw new AppError(errorId, "Filter refers to the current user but none was supplied");
  }
  return {
    ...def,
    conditions: def.conditions.map((c) =>
      isCurrentUserCondition(c) ? { ...c, value: currentUserId } : c,
    ),
  };
}
