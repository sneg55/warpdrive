import { TRPCClientError } from "@trpc/client";
import { describe, expect, test } from "vitest";
import { ERROR_IDS } from "@/constants/errorIds";
import { thrownErrorId } from "./reportedError";

describe("thrownErrorId", () => {
  test("reads a registered id from a thrown error message, the way tRPC carries it", () => {
    expect(thrownErrorId(new TRPCClientError(ERROR_IDS.AUTH_CSRF))).toBe(ERROR_IDS.AUTH_CSRF);
  });

  test("returns undefined for a message that is not a registered id", () => {
    expect(thrownErrorId(new Error("Failed to fetch"))).toBeUndefined();
    expect(thrownErrorId("E_NOT_REAL")).toBeUndefined();
    expect(thrownErrorId(null)).toBeUndefined();
  });
});
