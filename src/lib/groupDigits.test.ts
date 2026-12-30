import { describe, expect, it } from "vitest";
import { groupDigits } from "./groupDigits";

describe("groupDigits", () => {
  it.each([
    ["47600000.00", "47,600,000"],
    ["5000000", "5,000,000"],
    ["999.00", "999"],
    ["1234.50", "1,234.50"],
    ["-1234567.00", "-1,234,567"],
    ["9999999999999999.00", "9,999,999,999,999,999"],
  ])("writes %s as %s", (stored, shown) => {
    expect(groupDigits(stored)).toBe(shown);
  });

  it.each(["", "about 5M", "1,000", "12."])("leaves %j unchanged", (stored) => {
    expect(groupDigits(stored)).toBe(stored);
  });
});
