import { describe, expect, test } from "vitest";
import { can } from "@/features/permissions/can";
import type { PermSetUser } from "@/features/permissions/effective";
import type { VisiblePersonOrOrg } from "@/features/permissions/types";
import { toContactActor } from "./actorAdapters";

const REPORT = "report-user";

const manager: PermSetUser = {
  id: "manager-user",
  type: "regular",
  isActive: true,
  groupIds: new Set(),
  flags: new Set(["contact.edit_own", "contact.edit_team"]),
  managedUserIds: new Set([REPORT]),
};

const reportsPerson: VisiblePersonOrOrg = {
  kind: "person",
  ownerId: REPORT,
  visibilityLevel: "all",
  visibilityGroupId: null,
  visibleToUserIds: [],
};

describe("toContactActor", () => {
  test("a manager with contact.edit_team can edit a report's person through the contact actor", () => {
    expect(can(toContactActor(manager), "contact.edit", reportsPerson)).toBe(true);
  });
});
