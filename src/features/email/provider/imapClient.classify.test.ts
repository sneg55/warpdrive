import { AuthenticationFailure, ImapFlowErrorCode } from "imapflow";
import { expect, it } from "vitest";
import { classifyImapError } from "./imapClient";

function withCode(code: string): Error {
  const e = new Error("boom");
  (e as { code?: string }).code = code;
  return e;
}

it("maps an AuthenticationFailure to E_IMAP_001", () => {
  const result = classifyImapError(new AuthenticationFailure("NO AUTHENTICATIONFAILED"));
  expect(result.id).toBe("E_IMAP_001");
});

it("maps an authenticationFailed flag to E_IMAP_001 without the class", () => {
  const e = new Error("denied");
  (e as { authenticationFailed?: boolean }).authenticationFailed = true;
  expect(classifyImapError(e).id).toBe("E_IMAP_001");
});

it("maps a TLS failure to E_IMAP_002", () => {
  const e = new Error("tls");
  (e as { tlsFailed?: boolean }).tlsFailed = true;
  expect(classifyImapError(e).id).toBe("E_IMAP_002");
});

const connectionCodes = [
  "ECONNREFUSED",
  "ENOTFOUND",
  "ETIMEDOUT",
  "ECONNRESET",
  "EAI_AGAIN",
  "DEPTH_ZERO_SELF_SIGNED_CERT",
  "SELF_SIGNED_CERT_IN_CHAIN",
  "UNABLE_TO_VERIFY_LEAF_SIGNATURE",
  "ERR_TLS_CERT_ALTNAME_INVALID",
  "CERT_HAS_EXPIRED",
  ImapFlowErrorCode.CONNECT_TIMEOUT,
  ImapFlowErrorCode.GREETING_TIMEOUT,
  ImapFlowErrorCode.NoConnection,
];

for (const code of connectionCodes) {
  it(`maps ${code} to E_IMAP_002`, () => {
    expect(classifyImapError(withCode(code)).id).toBe("E_IMAP_002");
  });
}

it("maps an unrecognized error to E_IMAP_002", () => {
  expect(classifyImapError(new Error("weird")).id).toBe("E_IMAP_002");
});
