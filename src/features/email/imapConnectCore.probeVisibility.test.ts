import { expect, it } from "vitest";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import { err, ok } from "@/types/result";
import { visibleProbeResult } from "./imapConnectCore";

const probe = {
  folders: [{ path: "INBOX", attributes: ["\\Inbox"], uidValidity: 1, uidNext: 2 }],
};

it("keeps probe failure details for administrators", () => {
  const failure = err(new AppError(ERROR_IDS.IMAP_CERTIFICATE_REJECTED, "tls", {}));
  expect(visibleProbeResult(failure, true)).toBe(failure);
});

it("collapses every probe failure to a generic connection error for non-admins", () => {
  for (const id of [
    ERROR_IDS.IMAP_CERTIFICATE_REJECTED,
    ERROR_IDS.IMAP_LOGIN_FAILED,
    ERROR_IDS.IMAP_CONNECTION_FAILED,
  ]) {
    const failure = err(new AppError(id, "probe failed", { code: "ERR_SSL_WRONG_VERSION_NUMBER" }));
    const visible = visibleProbeResult(failure, false);
    expect(visible.ok).toBe(false);
    if (visible.ok) return;
    expect(visible.error.id).toBe("E_IMAP_002");
    expect(visible.error.context).toEqual({});
  }
});

it("passes a successful probe through unchanged", () => {
  const success = ok(probe);
  expect(visibleProbeResult(success, false)).toBe(success);
});
