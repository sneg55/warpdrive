import { describe, expect, test } from "vitest";
import type { PermissionFlagKey } from "@/constants/permissionFlags";
import type { Action } from "./actions-meta";
import { can } from "./can";
import type { PermSetUser } from "./effective";
import { missingFlag } from "./missingFlag";
import type { VisibleActivity, VisibleDeal, VisibleRecord } from "./types";

const ME = "me";
const REPORT = "report";
const STRANGER = "stranger";

function user(flags: PermissionFlagKey[], over: Partial<PermSetUser> = {}): PermSetUser {
  return {
    id: ME,
    type: "regular",
    isActive: true,
    groupIds: new Set(),
    flags: new Set(flags),
    managedUserIds: new Set([REPORT]),
    ...over,
  };
}

function deal(
  ownerId: string | null,
  visibilityLevel: VisibleDeal["visibilityLevel"] = "all",
): VisibleDeal {
  return {
    kind: "deal",
    ownerId,
    visibilityLevel,
    visibilityGroupId: null,
    visibleToUserIds: [],
    pipelineVisibilityGroupId: null,
  };
}

function activity(ownerId: string, assigneeId: string): VisibleActivity {
  return {
    kind: "activity",
    ownerId,
    assigneeId,
    visibilityLevel: "all",
    visibilityGroupId: null,
    visibleToUserIds: [],
    pipelineVisibilityGroupId: null,
  };
}

describe("missingFlag rules", () => {
  test("a global action names the action itself", () => {
    expect(missingFlag(user([]), "deal.create")).toBe("deal.create");
  });

  test("an ownership action on the actor's own record names the _own flag", () => {
    expect(missingFlag(user([]), "deal.edit", deal(ME))).toBe("deal.edit_own");
  });

  test("a team-scoped action on a managed owner's record names the _team flag", () => {
    expect(missingFlag(user(["deal.edit_own"]), "deal.edit", deal(REPORT))).toBe("deal.edit_team");
  });

  test("an action without a _team variant on a managed owner's record names the _any flag", () => {
    expect(missingFlag(user([]), "deal.delete", deal(REPORT))).toBe("deal.delete_any");
  });

  test("an ownership action on someone else's record names the _any flag", () => {
    expect(missingFlag(user(["deal.edit_own"]), "deal.edit", deal(STRANGER))).toBe("deal.edit_any");
  });

  test("an allowed action names nothing", () => {
    expect(missingFlag(user(["deal.edit_own"]), "deal.edit", deal(ME))).toBeNull();
  });

  test("an admin names nothing", () => {
    expect(missingFlag(user([], { type: "admin" }), "deal.edit", deal(STRANGER))).toBeNull();
  });

  test("an activity's assignee is already allowed to edit it", () => {
    expect(missingFlag(user([]), "activity.edit", activity(STRANGER, ME))).toBeNull();
  });

  test("an inactive user names nothing", () => {
    expect(missingFlag(user([], { isActive: false }), "deal.create")).toBeNull();
  });

  test("a record-scoped action without a record names nothing", () => {
    expect(missingFlag(user([]), "deal.edit")).toBeNull();
  });

  test("a record the user can't see names nothing", () => {
    expect(missingFlag(user([]), "deal.edit", deal(STRANGER, "owner"))).toBeNull();
  });

  test("activity.complete has no flag to name", () => {
    expect(missingFlag(user([]), "activity.complete", activity(STRANGER, STRANGER))).toBeNull();
  });
});

const ACTIONS: Action[] = [
  "deal.create",
  "pipeline.manage",
  "deal.edit",
  "deal.delete",
  "deal.changeOwner",
  "contact.edit",
  "activity.edit",
  "activity.delete",
  "record.share",
  "activity.complete",
];

const FLAG_SETS: PermissionFlagKey[][] = [
  [],
  ["deal.edit_own"],
  ["deal.edit_team"],
  ["deal.edit_own", "deal.edit_team"],
  ["deal.delete_own", "contact.edit_own", "activity.edit_own"],
  ["contact.edit_team", "activity.edit_team", "deal.changeOwner_team"],
];

function recordsFor(action: Action): (VisibleRecord | undefined)[] {
  if (action.startsWith("contact.")) {
    return [ME, REPORT, STRANGER].map((ownerId) => ({
      kind: "person" as const,
      ownerId,
      visibilityLevel: "all" as const,
      visibilityGroupId: null,
      visibleToUserIds: [],
    }));
  }
  if (action.startsWith("activity.")) {
    return [
      activity(ME, STRANGER),
      activity(REPORT, STRANGER),
      activity(STRANGER, STRANGER),
      activity(STRANGER, ME),
    ];
  }
  return [undefined, deal(ME), deal(REPORT), deal(STRANGER), deal(REPORT, "owner")];
}

describe("missingFlag properties", () => {
  for (const action of ACTIONS) {
    for (const flags of FLAG_SETS) {
      for (const record of recordsFor(action)) {
        const label = `${action} with [${flags.join(",")}] on ${record?.ownerId ?? "no record"}`;
        test(`a named flag turns the denial into an allow: ${label}`, () => {
          const actor = user(flags);
          const named = missingFlag(actor, action, record);
          if (can(actor, action, record)) {
            expect(named).toBeNull();
            return;
          }
          if (named === null) return;
          expect(can(user([...flags, named]), action, record)).toBe(true);
        });
      }
    }
  }
});
