import { describe, expect, it } from "vitest";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import { resolveCurrentUser } from "./currentUser";

const USER = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";

function def(conditions: Array<{ field: string; op: string; value?: string | string[] }>) {
  return { combinator: "and" as const, conditions };
}

describe("resolveCurrentUser", () => {
  it("replaces me with the user id on an ownerId eq condition", () => {
    const r = resolveCurrentUser(
      def([{ field: "ownerId", op: "eq", value: "me" }]),
      USER,
      ERROR_IDS.DEAL_FILTER_INVALID,
    );
    expect(r.conditions[0]?.value).toBe(USER);
  });

  it("replaces me on neq", () => {
    const r = resolveCurrentUser(
      def([{ field: "ownerId", op: "neq", value: "me" }]),
      USER,
      ERROR_IDS.DEAL_FILTER_INVALID,
    );
    expect(r.conditions[0]?.value).toBe(USER);
  });

  it("leaves other owner ids and other fields untouched", () => {
    const input = def([
      { field: "ownerId", op: "eq", value: OTHER },
      { field: "title", op: "eq", value: "me" },
    ]);
    const r = resolveCurrentUser(input, USER, ERROR_IDS.DEAL_FILTER_INVALID);
    expect(r.conditions).toEqual(input.conditions);
  });

  it("does not mutate the input definition", () => {
    const input = def([{ field: "ownerId", op: "eq", value: "me" }]);
    resolveCurrentUser(input, USER, ERROR_IDS.DEAL_FILTER_INVALID);
    expect(input.conditions[0]?.value).toBe("me");
  });

  it("rejects me when there is no current user id", () => {
    const run = () =>
      resolveCurrentUser(
        def([{ field: "ownerId", op: "eq", value: "me" }]),
        undefined,
        ERROR_IDS.LEAD_FILTER_INVALID,
      );
    expect(run).toThrow(AppError);
    expect(run).toThrow(expect.objectContaining({ id: ERROR_IDS.LEAD_FILTER_INVALID }));
  });

  it("accepts a definition without me when there is no current user id", () => {
    const input = def([{ field: "ownerId", op: "eq", value: OTHER }]);
    expect(resolveCurrentUser(input, undefined, ERROR_IDS.DEAL_FILTER_INVALID)).toEqual(input);
  });
});
