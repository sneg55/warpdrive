import { describe, expect, test } from "vitest";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import { causeOf } from "./causeOf";

describe("causeOf", () => {
  test("gives the Postgres code of a wrapped database error, never its message", () => {
    const wrapped = new Error("insert failed for jane@example.com", {
      cause: Object.assign(new Error("duplicate"), { code: "23505" }),
    });
    expect(causeOf(wrapped)).toBe("23505");
  });

  test("gives the id of an AppError", () => {
    const error = new AppError(ERROR_IDS.DB_INSERT_FAILED, "failed for jane@example.com");
    expect(causeOf(error)).toBe(ERROR_IDS.DB_INSERT_FAILED);
  });

  test("gives the class of other errors and the type of anything else", () => {
    expect(causeOf(new TypeError("jane@example.com"))).toBe("TypeError");
    expect(causeOf("jane@example.com")).toBe("string");
  });
});
