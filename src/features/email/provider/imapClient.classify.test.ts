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

const connectionCodes = [
  "ECONNREFUSED",
  "ENOTFOUND",
  "ETIMEDOUT",
  "ECONNRESET",
  "EAI_AGAIN",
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

const certificateCodes = [
  "DEPTH_ZERO_SELF_SIGNED_CERT",
  "SELF_SIGNED_CERT_IN_CHAIN",
  "UNABLE_TO_VERIFY_LEAF_SIGNATURE",
  "ERR_TLS_CERT_ALTNAME_INVALID",
  "CERT_HAS_EXPIRED",
  "ERR_TLS_CERT_SIGNATURE_ALGORITHM_UNSUPPORTED",
];

for (const code of certificateCodes) {
  it(`maps ${code} to the certificate error so the dialog can offer the opt-in`, () => {
    expect(classifyImapError(withCode(code)).id).toBe("E_IMAP_013");
  });
}

it("maps a refused STARTTLS separately from a certificate failure", () => {
  const e = new Error("Server does not support STARTTLS");
  (e as { tlsFailed?: boolean }).tlsFailed = true;
  expect(classifyImapError(e).id).toBe("E_IMAP_017");
});

it("still maps a tlsFailed certificate error to E_IMAP_013", () => {
  const e = new Error("certificate rejected");
  Object.assign(e, { tlsFailed: true, code: "DEPTH_ZERO_SELF_SIGNED_CERT" });
  expect(classifyImapError(e).id).toBe("E_IMAP_013");
});

it("still maps a plain refused connection to E_IMAP_002", () => {
  expect(classifyImapError(withCode("ECONNREFUSED")).id).toBe("E_IMAP_002");
});
