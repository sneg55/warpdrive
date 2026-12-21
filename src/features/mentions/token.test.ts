import { expect, it } from "vitest";
import { parseMentions } from "./parse";
import { formatMentionToken, mentionsAsPlainText, splitMentions } from "./token";

const ID = "11111111-1111-1111-1111-111111111111";

it.each([
  "Jane Roe",
  "jane@example.com",
  "J. [Ops] Roe",
  "x".repeat(120),
  "]",
])("formats a token the parser resolves back to the same user for %s", (name) => {
  expect(parseMentions(`hi ${formatMentionToken(name, ID)}!`).map((t) => t.userId)).toEqual([ID]);
});

it("splits a body into text and mention parts", () => {
  expect(splitMentions(`hi @[jane@example.com](${ID}), ok`)).toEqual([
    { kind: "text", value: "hi " },
    { kind: "mention", name: "jane@example.com", userId: ID },
    { kind: "text", value: ", ok" },
  ]);
});

it("replaces tokens with @name in plain text and leaves other text alone", () => {
  expect(mentionsAsPlainText(`ask @[Jane Roe](${ID}) or @[Bad](nope)`)).toBe(
    "ask @Jane Roe or @[Bad](nope)",
  );
});
