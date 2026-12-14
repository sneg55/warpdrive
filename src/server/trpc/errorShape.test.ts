import { TRPCError } from "@trpc/server";
import { describe, expect, it } from "vitest";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import { flagDenied } from "@/features/permissions/denial";
import { denialData } from "./errorShape";

describe("denialData", () => {
  it("exposes the denial of a permission error carried as the cause", () => {
    const error = new TRPCError({
      code: "FORBIDDEN",
      message: "E_PERM_001",
      cause: flagDenied("data.import"),
    });
    expect(denialData(error)).toEqual({ denial: { kind: "flag", flag: "data.import" } });
  });

  it("adds nothing for any other error", () => {
    const error = new TRPCError({
      code: "FORBIDDEN",
      message: "E_PERM_001",
      cause: new AppError(ERROR_IDS.PERM_DENIED, "denied"),
    });
    expect(denialData(error)).toEqual({});
  });
});
