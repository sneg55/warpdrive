import { describe, expect, it } from "vitest";
import { EMAIL_PROVIDER } from "@/constants/email";
import { PROVIDER_CAPABILITIES } from "./capabilities";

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
});
