import { describe, expect, test } from "vitest";
import { ERROR_IDS } from "@/constants/errorIds";
import { COMPOSER_STRINGS } from "./composer.constants";
import { denialEventProps, sendFailureMessage } from "./sendFailure";

describe("sendFailureMessage", () => {
  test("a build that moved under an open page asks for a reload, never a retry", () => {
    const msg = sendFailureMessage(ERROR_IDS.UI_STALE_BUILD);
    expect(msg).toContain("Reload");
    expect(msg).not.toMatch(/try again/i);
  });

  test("a revoked Google grant names reconnecting, not retrying", () => {
    const msg = sendFailureMessage(ERROR_IDS.GMAIL_GRANT_REVOKED);
    expect(msg).toMatch(/reconnect/i);
    expect(msg).not.toMatch(/try again/i);
  });

  test("an unreadable attachment points at the attachment", () => {
    expect(sendFailureMessage(ERROR_IDS.GMAIL_ATTACHMENT_DENIED)).toMatch(/attachment/i);
  });

  test("a dead session asks for a reload rather than a blind retry", () => {
    expect(sendFailureMessage(ERROR_IDS.AUTH_SESSION_DEAD)).toContain("Reload");
    expect(sendFailureMessage(ERROR_IDS.AUTH_CSRF)).toContain("Reload");
  });

  test("a mailbox denial names the reason instead of blaming the session", () => {
    const msg = sendFailureMessage({
      id: ERROR_IDS.PERM_DENIED,
      denial: { kind: "reason", reason: "mailbox_access" },
    });
    expect(msg).toContain("You can't use this mailbox");
    expect(msg).not.toContain("Reload");
  });

  test("the telemetry props carry the denial flag or reason", () => {
    expect(denialEventProps({ kind: "flag", flag: "filter.share" })).toEqual({
      denialFlag: "filter.share",
    });
    expect(denialEventProps({ kind: "reason", reason: "mailbox_access" })).toEqual({
      denialReason: "mailbox_access",
    });
    expect(denialEventProps(undefined)).toEqual({});
  });

  test("a transient Gmail failure is the one case where retrying is the advice", () => {
    expect(sendFailureMessage(ERROR_IDS.GMAIL_API_EXHAUSTED)).toMatch(/again/i);
  });

  test("an unconfirmed send never asserts the mail failed", () => {
    const msg = sendFailureMessage(ERROR_IDS.UI_ACTION_UNCONFIRMED);
    expect(msg).toBe(COMPOSER_STRINGS.sendUnconfirmed);
  });

  test("an id with no mapping still says something, rather than rendering the id", () => {
    const msg = sendFailureMessage(ERROR_IDS.UI_ERROR_UNIDENTIFIED);
    expect(msg.length).toBeGreaterThan(0);
    expect(msg).not.toContain(ERROR_IDS.UI_ERROR_UNIDENTIFIED);
  });

  test("every distinct cause reads differently, so the banner is diagnostic", () => {
    const ids = [
      ERROR_IDS.UI_STALE_BUILD,
      ERROR_IDS.GMAIL_GRANT_REVOKED,
      ERROR_IDS.GMAIL_ATTACHMENT_DENIED,
      ERROR_IDS.AUTH_SESSION_DEAD,
      ERROR_IDS.GMAIL_SEND_INPUT_INVALID,
      ERROR_IDS.GMAIL_TOKEN_DECRYPT_FAILED,
    ];
    const messages = ids.map((id) => sendFailureMessage(id));
    expect(new Set(messages).size).toBe(ids.length);
  });

  test("too many recipients for an agentic mailbox names the 50-recipient cap", () => {
    expect(sendFailureMessage(ERROR_IDS.AINBOX_TOO_MANY_RECIPIENTS)).toBe(
      "This mailbox can send to at most 50 recipients per message.",
    );
  });

  test("a send the provider refused names the refusal, not a blind retry", () => {
    expect(sendFailureMessage(ERROR_IDS.AINBOX_SEND_REJECTED)).toMatch(/refused/i);
    expect(sendFailureMessage(ERROR_IDS.GMAIL_SEND_REJECTED)).toMatch(/refused/i);
  });

  test("a rejected agentic access token asks for a reconnect", () => {
    expect(sendFailureMessage(ERROR_IDS.AINBOX_AUTH_FAILED)).toMatch(/reconnect/i);
  });

  test("a send that may have gone out asks to check Sent before retrying", () => {
    expect(sendFailureMessage(ERROR_IDS.GMAIL_SEND_MAY_HAVE_SENT)).toBe(
      "This email may have been sent. Check Sent before trying again.",
    );
  });
});
