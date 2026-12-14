import { expect, it, vi } from "vitest";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import { err, ok } from "@/types/result";
import { survivingMessageIds, trashedProviderMessageIds } from "./imapTrashReconcile";
import type { ImapSession } from "./provider/imapClient";

it("strips the angle brackets IMAP envelopes keep so ids match stored message ids", () => {
  expect(
    trashedProviderMessageIds([
      { messageId: "<keep@x.test>" },
      { messageId: " <spaced@x.test> " },
      { messageId: "bare@x.test" },
    ]),
  ).toEqual(["keep@x.test", "spaced@x.test", "bare@x.test"]);
});

it("drops absent and empty message ids", () => {
  expect(
    trashedProviderMessageIds([{ messageId: null }, { messageId: "" }, { messageId: "<>" }]),
  ).toEqual([]);
});

it("collects normalized ids from every surviving folder", async () => {
  const envelopes = {
    INBOX: [
      { uid: 1, messageId: "<root@x.test>" },
      { uid: 2, messageId: null },
    ],
    Sent: [
      { uid: 1, messageId: "reply@x.test" },
      { uid: 2, messageId: "<root@x.test>" },
    ],
  } as const;
  const fetchEnvelopes = vi.fn((folder: string) =>
    Promise.resolve(ok([...envelopes[folder as keyof typeof envelopes]])),
  );
  const session = { fetchEnvelopes } as unknown as ImapSession;

  const result = await survivingMessageIds(
    session,
    [
      { folder: "INBOX", lastUid: 12 },
      { folder: "Sent", lastUid: 7 },
    ],
    AbortSignal.timeout(1000),
  );

  expect(result).toEqual(ok(["root@x.test", "reply@x.test"]));
  expect(fetchEnvelopes).toHaveBeenCalledWith(
    "INBOX",
    { from: 1, to: 12 },
    expect.any(AbortSignal),
  );
  expect(fetchEnvelopes).toHaveBeenCalledWith("Sent", { from: 1, to: 7 }, expect.any(AbortSignal));
});

it("propagates a surviving-folder fetch failure", async () => {
  const session = {
    fetchEnvelopes: vi.fn(() =>
      Promise.resolve(err(new AppError(ERROR_IDS.IMAP_CONNECTION_FAILED, "boom", {}))),
    ),
  } as unknown as ImapSession;

  const result = await survivingMessageIds(
    session,
    [{ folder: "INBOX", lastUid: 1 }],
    AbortSignal.timeout(1000),
  );

  expect(result.ok ? null : result.error.id).toBe("E_IMAP_002");
});
