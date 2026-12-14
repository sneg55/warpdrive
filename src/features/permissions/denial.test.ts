import { describe, expect, test } from "vitest";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import { clientErr } from "@/types/actionResult";
import { flagDenied, PermissionDeniedError, permDenied, reasonDenied } from "./denial";
import type { PermSetUser } from "./effective";

const actor: PermSetUser = {
  id: "me",
  type: "regular",
  isActive: true,
  groupIds: new Set(),
  flags: new Set(["deal.edit_own"]),
};

const othersDeal = {
  kind: "deal" as const,
  ownerId: "someone",
  visibilityLevel: "all" as const,
  visibilityGroupId: null,
  visibleToUserIds: [],
  pipelineVisibilityGroupId: null,
};

describe("permission denials", () => {
  test("permDenied names the flag the actor is missing", () => {
    const e = permDenied(actor, "deal.edit", othersDeal);
    expect(e).toBeInstanceOf(PermissionDeniedError);
    expect(e.id).toBe(ERROR_IDS.PERM_DENIED);
    expect(e.denial).toEqual({ kind: "flag", flag: "deal.edit_any" });
  });

  test("permDenied carries a null denial when no flag would help", () => {
    expect(permDenied({ ...actor, isActive: false }, "deal.create").denial).toBeNull();
  });

  test("flagDenied carries the flag it is given", () => {
    expect(flagDenied("pipeline.manage").denial).toEqual({ kind: "flag", flag: "pipeline.manage" });
  });

  test("reasonDenied carries the reason it is given", () => {
    expect(reasonDenied("admin_only").denial).toEqual({ kind: "reason", reason: "admin_only" });
  });
});

describe("clientErr with a denial", () => {
  test("copies the denial to the client error", () => {
    const r = clientErr(flagDenied("bulk.edit", { dealId: "secret" }));
    expect(structuredClone(r)).toEqual({
      ok: false,
      error: { id: ERROR_IDS.PERM_DENIED, denial: { kind: "flag", flag: "bulk.edit" } },
    });
  });

  test("leaves the denial out for any other error", () => {
    expect(clientErr(new AppError(ERROR_IDS.PERM_DENIED, "denied")).error).not.toHaveProperty(
      "denial",
    );
  });

  test("leaves the denial out when it is null", () => {
    expect(
      clientErr(permDenied({ ...actor, isActive: false }, "deal.create")).error,
    ).not.toHaveProperty("denial");
  });
});
