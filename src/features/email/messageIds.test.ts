import { describe, expect, it } from "vitest";
import { messageIdsIn } from "./messageIds";

describe("messageIdsIn", () => {
  it.each<[string | null | undefined, string[]]>([
    [null, []],
    [undefined, []],
    ["", []],
    ["<a@x> <b@x>", ["<a@x>", "<b@x>"]],
    ["<a@x>\r\n\t<b@x>", ["<a@x>", "<b@x>"]],
    ["<a@x><b@x>", ["<a@x>", "<b@x>"]],
    ["a@x", ["<a@x>"]],
    ['["a@x","b@x"]', ["<a@x>", "<b@x>"]],
    ["<no-at-sign>", []],
  ])("reads %j", (headers, ids) => {
    expect(messageIdsIn(headers)).toEqual(ids);
  });

  it("reads a huge header without an id in it quickly", () => {
    const started = performance.now();
    expect(messageIdsIn("a".repeat(1_000_000))).toEqual([]);
    expect(performance.now() - started).toBeLessThan(1000);
  });
});
