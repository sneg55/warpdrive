import { AppError, ERROR_IDS } from "@/constants/errorIds";
import { can } from "@/features/permissions/can";
import { permDenied, reasonDenied } from "@/features/permissions/denial";
import type { PermSetUser } from "@/features/permissions/effective";
import { err, ok, type Result } from "@/types/result";

export function requireManage(actor: PermSetUser | null): Result<PermSetUser, AppError> {
  if (actor === null) return err(new AppError(ERROR_IDS.AUTH_SESSION_DEAD, "no session", {}));
  if (!can(actor, "permissions.manage")) return err(permDenied(actor, "permissions.manage"));
  return ok(actor);
}

export function requireAdmin(actor: PermSetUser | null): Result<PermSetUser, AppError> {
  if (actor === null) return err(new AppError(ERROR_IDS.AUTH_SESSION_DEAD, "no session", {}));
  if (actor.type !== "admin") return err(reasonDenied("admin_only"));
  return ok(actor);
}
