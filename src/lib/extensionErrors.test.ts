import { TRPCError } from "@trpc/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/extensions/shared/errorDetails", () => ({
  extensionErrorDetails: {
    E_EXT_PARCEL_001: {
      code: "CONFLICT",
      title: "The parcel already left",
      body: "Create a new parcel instead.",
    },
    E_EXT_PARCEL_002: { code: "TOO_MANY_REQUESTS", title: "Busy", body: "Try again later." },
  },
}));

import { actionErrorContent } from "@/components/shell/actionError";
import { AppError, ERROR_IDS, type ErrorId } from "@/constants/errorIds";
import { apiErrorStatus } from "@/features/api/http";
import { dealActionErrorContent } from "@/features/deal-workspace/dealActionError";
import { saveErrorMessage } from "@/features/inline-edit/saveError";
import { unwrap } from "@/server/unwrap";
import { err } from "@/types/result";
import { actionFailureMessage } from "./actionFailure";

const asErrorId = (id: string) => id as ErrorId;
const LEFT = asErrorId("E_EXT_PARCEL_001");
const BUSY = asErrorId("E_EXT_PARCEL_002");
const UNDECLARED = asErrorId("E_EXT_PARCEL_999");
const LEFT_TEXT = { title: "The parcel already left", body: "Create a new parcel instead." };
const COPY = {
  failed: "Could not save the deal",
  retry: "save the deal",
  unconfirmed: "the deal was saved",
  check: "Check it first.",
};

async function trpcCode(id: ErrorId): Promise<string | null> {
  const thrown: unknown = await unwrap(Promise.resolve(err(new AppError(id, "x")))).catch(
    (e: unknown) => e,
  );
  return thrown instanceof TRPCError ? thrown.code : null;
}

describe("an error id declared by an extension", () => {
  it("reaches tRPC callers with its declared code", async () => {
    expect(await trpcCode(LEFT)).toBe("CONFLICT");
    expect(await trpcCode(BUSY)).toBe("TOO_MANY_REQUESTS");
  });

  it("reaches REST callers with the matching status", () => {
    expect(apiErrorStatus(LEFT)).toBe(409);
    expect(apiErrorStatus(BUSY)).toBe(429);
  });

  it("shows its own text wherever core explains a failed action", () => {
    expect(actionErrorContent(LEFT)).toEqual(LEFT_TEXT);
    expect(dealActionErrorContent(LEFT)).toEqual(LEFT_TEXT);
    expect(saveErrorMessage(LEFT)).toBe(LEFT_TEXT.body);
    expect(actionFailureMessage(COPY, LEFT)).toBe(
      "Create a new parcel instead. (E_EXT_PARCEL_001)",
    );
    expect(actionErrorContent(LEFT, COPY)).toEqual({
      title: LEFT_TEXT.title,
      body: "Create a new parcel instead. (E_EXT_PARCEL_001)",
    });
  });
});

describe("an error id no extension declares", () => {
  it("is an internal error with the generic text", async () => {
    expect(await trpcCode(UNDECLARED)).toBe("INTERNAL_SERVER_ERROR");
    expect(apiErrorStatus(UNDECLARED)).toBe(500);
    expect(actionFailureMessage(COPY, UNDECLARED)).toBe(
      "Could not save the deal (E_EXT_PARCEL_999)",
    );
    expect(dealActionErrorContent(UNDECLARED)).toEqual(
      dealActionErrorContent(ERROR_IDS.UI_ERROR_UNIDENTIFIED),
    );
  });
});
