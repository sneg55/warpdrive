import { expect, it, vi } from "vitest";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import { err, ok } from "@/types/result";
import type { MailProvider } from "./provider/types";
import { outboundCopyDetails } from "./sendStore";

function capabilities(savesSentCopy: boolean): MailProvider["capabilities"] {
  return { canTrash: false, maxRecipients: null, savesSentCopy, idempotentSend: false };
}

const signal = AbortSignal.timeout(1000);

it("synthesizes the copy when the provider does not save sent mail", async () => {
  const sentCopy = vi.fn(() =>
    Promise.resolve(err(new AppError(ERROR_IDS.IMAP_SENT_COPY_FAILED, "no Sent folder", {}))),
  );

  const result = await outboundCopyDetails(
    { capabilities: capabilities(false), sentCopy },
    "m1@example.com",
    "root@example.com",
    signal,
  );

  expect(result).toEqual({ ok: true, value: { threadId: "root@example.com", snippet: null } });
  expect(sentCopy).not.toHaveBeenCalled();
});

it("reads the provider copy when the provider saves sent mail", async () => {
  const sentCopy = vi.fn(() => Promise.resolve(ok({ threadId: "t1", snippet: "hello" })));

  const result = await outboundCopyDetails(
    { capabilities: capabilities(true), sentCopy },
    "m1@example.com",
    "root@example.com",
    signal,
  );

  expect(result).toEqual({ ok: true, value: { threadId: "t1", snippet: "hello" } });
  expect(sentCopy).toHaveBeenCalledWith({ providerMessageId: "m1@example.com", signal });
});

it("uses the message id when the provider has no computed thread id", async () => {
  const sentCopy = vi.fn(() => Promise.resolve(ok({ threadId: "t1", snippet: null })));

  const result = await outboundCopyDetails(
    { capabilities: capabilities(false), sentCopy },
    "m1@example.com",
    null,
    signal,
  );

  expect(result).toEqual({ ok: true, value: { threadId: "m1@example.com", snippet: null } });
  expect(sentCopy).not.toHaveBeenCalled();
});
