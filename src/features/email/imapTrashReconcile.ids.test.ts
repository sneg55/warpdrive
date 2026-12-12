import { expect, it } from "vitest";
import { trashedProviderMessageIds } from "./imapTrashReconcile";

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
