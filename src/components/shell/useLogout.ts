"use client";
import { useActionError } from "@/components/shell/ActionErrorProvider";
import { CSRF_HEADER } from "@/constants/csrf";
import { ERROR_IDS } from "@/constants/errorIds";
import { settleAction } from "@/lib/actionFailure";
import { readCsrfToken } from "@/utils/csrfCookie";

const LOGOUT_TIMEOUT_MS = 15_000;

async function postLogout() {
  const res = await fetch("/auth/logout", {
    method: "POST",
    headers: { [CSRF_HEADER]: readCsrfToken() ?? "" },
    signal: AbortSignal.timeout(LOGOUT_TIMEOUT_MS),
  });
  return res.ok
    ? { ok: true as const }
    : { ok: false as const, error: { id: ERROR_IDS.AUTH_CSRF } };
}

export function useLogout(): () => Promise<void> {
  const reportError = useActionError();
  return async () => {
    const result = await settleAction(postLogout);
    if (!result.ok) {
      reportError(result.error);
      return;
    }
    window.location.assign("/login");
  };
}
