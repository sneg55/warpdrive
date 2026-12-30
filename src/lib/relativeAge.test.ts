import { describe, expect, it } from "vitest";
import { relativeAge } from "./relativeAge";

const now = new Date("2026-11-13T12:00:00.000Z");
const before = (minutes: number): Date => new Date(now.getTime() - minutes * 60_000);

describe("relativeAge", () => {
  it.each([
    [0.9, { unit: "now", count: 0 }],
    [1.9, { unit: "minute", count: 1 }],
    [59.9, { unit: "minute", count: 59 }],
    [90, { unit: "hour", count: 1 }],
    [23 * 60 + 59, { unit: "hour", count: 23 }],
    [36 * 60, { unit: "day", count: 1 }],
    [-5, { unit: "now", count: 0 }],
  ])("rounds %s minutes down", (minutes, expected) => {
    expect(relativeAge(before(minutes), now)).toEqual(expected);
  });
});
