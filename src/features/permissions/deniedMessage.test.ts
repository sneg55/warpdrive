import { describe, expect, test } from "vitest";
import { ALL_PERMISSION_FLAG_KEYS } from "@/constants/permissionFlags";
import { deniedContent } from "./deniedMessage";

describe("deniedContent", () => {
  test("a flag denial names the flag in plain words and points to the org admin", () => {
    expect(deniedContent({ kind: "flag", flag: "deal.edit_any" })).toEqual({
      title: "You don't have permission",
      body: "Your permission set doesn't allow editing deals owned by other people (deal.edit_any). Check with your organization admin, who can change your permission set.",
    });
  });

  test("a refused bulk stage move names deals, the only records bulk.edit covers", () => {
    expect(deniedContent({ kind: "flag", flag: "bulk.edit" }).body).toContain(
      "moving several deals to another stage at once (bulk.edit)",
    );
  });

  test("a reason denial gives the reason's own text", () => {
    expect(deniedContent({ kind: "reason", reason: "file_uploader" }).body).toBe(
      "Only the person who uploaded this file can finish the upload.",
    );
  });

  test("a refused activity completion says who can complete it", () => {
    expect(deniedContent({ kind: "reason", reason: "activity_completer" }).body).toBe(
      "Only the person assigned to this activity, the owner of the deal or contact it belongs to, or an admin can mark it done or reopen it.",
    );
  });

  test("a missing denial falls back to the generic text with the admin line", () => {
    expect(deniedContent(undefined).body).toBe(
      "You don't have permission to do this. Check with your organization admin, who can change your permission set.",
    );
  });

  test("every flag has its own wording", () => {
    const bodies = ALL_PERMISSION_FLAG_KEYS.map(
      (flag) => deniedContent({ kind: "flag", flag }).body,
    );
    expect(new Set(bodies).size).toBe(ALL_PERMISSION_FLAG_KEYS.length);
  });
});
