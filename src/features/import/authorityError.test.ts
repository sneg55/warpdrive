import { expect, it } from "vitest";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import { flagDenied } from "@/features/permissions/denial";
import { authorityError } from "./commitHelpers";

it("carries the denial of a permission failure on the row error", () => {
  expect(authorityError(flagDenied("data.import"))).toEqual([
    {
      field: "_",
      message: "E_PERM_001",
      denial: { kind: "flag", flag: "data.import" },
    },
  ]);
});

it("keeps a plain error as id only", () => {
  expect(authorityError(new AppError(ERROR_IDS.CONTACT_NOT_FOUND, "x", {}))).toEqual([
    { field: "_", message: ERROR_IDS.CONTACT_NOT_FOUND },
  ]);
});
