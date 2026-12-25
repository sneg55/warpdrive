import { describe, expect, it } from "vitest";
import { parseCsv } from "./csvParse";
import { escapeCsv, unescapeFormula } from "./csvSafe";

describe("a value written to CSV and read again", () => {
  it.each([
    "+1 555 0100",
    "-73.98",
    "=SUM(A1)",
    "@home",
    "plain",
    "it's",
    "'quoted'",
    "",
  ])("is %j again", (value) => {
    const csv = `${escapeCsv(value)},last\n${escapeCsv(value)},x\n`;
    const { headers, rows } = parseCsv(csv);
    expect(headers[0]).toBe(value);
    expect(rows[0]?.[value]).toBe(value);
  });

  it("keeps an apostrophe that does not guard a formula", () => {
    expect(unescapeFormula("'90s")).toBe("'90s");
    expect(unescapeFormula("''=x")).toBe("''=x");
  });
});
