import { describe, expect, it } from "vitest";
import { EMAIL_PROVIDER } from "@/constants/email";
import { capabilitiesFor, PROVIDER_CAPABILITIES } from "./capabilities";
import type { MailProviderCapabilities } from "./types";

describe("PROVIDER_CAPABILITIES", () => {
  it("covers every provider kind", () => {
    expect(Object.keys(PROVIDER_CAPABILITIES).sort()).toEqual([...EMAIL_PROVIDER].sort());
  });

  it("gmail trashes threads and has no recipient cap", () => {
    expect(PROVIDER_CAPABILITIES.gmail).toEqual({
      canTrash: true,
      maxRecipients: null,
      savesSentCopy: true,
      idempotentSend: false,
    });
  });

  it("agentic cannot trash, caps recipients and retries sends safely", () => {
    expect(PROVIDER_CAPABILITIES.agentic_inbox).toEqual({
      canTrash: false,
      maxRecipients: 50,
      savesSentCopy: true,
      idempotentSend: true,
    });
  });

  it("imap defaults are conservative until the connect probe says otherwise", () => {
    expect(PROVIDER_CAPABILITIES.imap).toEqual({
      canTrash: false,
      maxRecipients: null,
      savesSentCopy: false,
      idempotentSend: false,
    });
  });
});

describe("capabilitiesFor", () => {
  it("prefers the stored capabilities over the static defaults", () => {
    const stored: MailProviderCapabilities = {
      canTrash: true,
      maxRecipients: null,
      savesSentCopy: true,
      idempotentSend: false,
    };
    expect(capabilitiesFor("imap", stored)).toEqual(stored);
  });

  it("falls back to the static defaults when nothing is stored", () => {
    expect(capabilitiesFor("imap", null)).toEqual(PROVIDER_CAPABILITIES.imap);
    expect(capabilitiesFor("gmail", null)).toEqual(PROVIDER_CAPABILITIES.gmail);
    expect(capabilitiesFor("agentic_inbox", null)).toEqual(PROVIDER_CAPABILITIES.agentic_inbox);
  });
});
