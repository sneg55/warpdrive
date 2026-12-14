import type { DenialReason } from "@/constants/denialReasons";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import type { PermissionFlagKey } from "@/constants/permissionFlags";
import type { Denial } from "@/types/denial";
import type { Action } from "./actions-meta";
import type { PermSetUser } from "./effective";
import { missingFlag } from "./missingFlag";
import type { VisibleRecord } from "./types";

export class PermissionDeniedError extends AppError {
  readonly denial: Denial | null;

  constructor(denial: Denial | null, context?: Record<string, unknown>) {
    super(ERROR_IDS.PERM_DENIED, describe(denial), context);
    this.name = "PermissionDeniedError";
    this.denial = denial;
  }
}

function describe(denial: Denial | null): string {
  if (denial === null) return "permission denied";
  return denial.kind === "flag"
    ? `permission denied: missing ${denial.flag}`
    : `permission denied: ${denial.reason}`;
}

export function permDenied(
  user: PermSetUser,
  action: Action,
  record?: VisibleRecord,
  context?: Record<string, unknown>,
): PermissionDeniedError {
  const flag = missingFlag(user, action, record);
  return new PermissionDeniedError(flag === null ? null : { kind: "flag", flag }, context);
}

export function flagDenied(
  flag: PermissionFlagKey,
  context?: Record<string, unknown>,
): PermissionDeniedError {
  return new PermissionDeniedError({ kind: "flag", flag }, context);
}

export function reasonDenied(
  reason: DenialReason,
  context?: Record<string, unknown>,
): PermissionDeniedError {
  return new PermissionDeniedError({ kind: "reason", reason }, context);
}
