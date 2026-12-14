import { type TRPC_ERROR_CODE_KEY, TRPCError } from "@trpc/server";
import { PermissionDeniedError } from "@/features/permissions/denial";
import type { Denial } from "@/types/denial";

export function denialData(error: TRPCError): { denial?: Denial } {
  const cause = error.cause;
  if (!(cause instanceof PermissionDeniedError) || cause.denial === null) return {};
  return { denial: cause.denial };
}

export function trpcDenied(code: TRPC_ERROR_CODE_KEY, denied: PermissionDeniedError): TRPCError {
  return new TRPCError({ code, message: denied.id, cause: denied });
}
