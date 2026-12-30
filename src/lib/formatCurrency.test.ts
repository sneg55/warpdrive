import { describe, expect, it } from "vitest";
import { formatCurrency } from "./formatCurrency";

describe("formatCurrency", () => {
  it("formats a decimal string as a whole-dollar amount with a thousands separator", () => {
    expect(formatCurrency("25000.00", "USD")).toBe("$25,000");
  });

  it("rounds fractional cents to whole dollars", () => {
    expect(formatCurrency("1234567.89", "USD")).toBe("$1,234,568");
  });

  it("formats zero", () => {
    expect(formatCurrency("0", "USD")).toBe("$0");
  });

  it("accepts a number", () => {
    expect(formatCurrency(4200, "USD")).toBe("$4,200");
  });

  it("returns empty string for non-numeric input", () => {
    expect(formatCurrency("abc", "USD")).toBe("");
  });

  it("honors a non-default currency", () => {
    expect(formatCurrency("1000", "EUR")).toBe("€1,000");
  });
});

describe("formatCurrency keeping entered cents", () => {
  it("drops the cents of a whole amount", () => {
    expect(formatCurrency(5000, "USD", { keepCents: true })).toBe("$5,000");
  });

  it("keeps the cents of an amount that has them", () => {
    expect(formatCurrency(5000.5, "USD", { keepCents: true })).toBe("$5,000.50");
  });
});
