import { describe, expect, it } from "vitest";
import { ERROR_IDS } from "@/constants/errorIds";
import { PermissionDeniedError } from "@/features/permissions/denial";
import type { PermSetUser } from "@/features/permissions/effective";
import { requireManage } from "./adminGate";

const regular: PermSetUser = {
  id: "u1",
  type: "regular",
  isActive: true,
  groupIds: new Set(),
  flags: new Set(),
};

describe("requireManage", () => {
  it("names permissions.manage for a user without it", () => {
    const r = requireManage(regular);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.error).toBeInstanceOf(PermissionDeniedError);
    expect(r.error instanceof PermissionDeniedError && r.error.denial).toEqual({
      kind: "flag",
      flag: "permissions.manage",
    });
  });

  it("reports a missing session as a dead session", () => {
    const r = requireManage(null);
    expect(r.ok === false && r.error.id).toBe(ERROR_IDS.AUTH_SESSION_DEAD);
  });

  it("lets a user holding permissions.manage through", () => {
    expect(requireManage({ ...regular, flags: new Set(["permissions.manage"]) }).ok).toBe(true);
  });
});
