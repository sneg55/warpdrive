import { describe, expect, test } from "vitest";
import { apiDealCreateInput, apiDealPatchInput, parseDealListQuery } from "./dealsSchemas";

const UUID_A = "b15f0e64-8d1c-4f3a-9e2b-6a7c5d4e3f21";
const UUID_B = "0c9a1e64-8d1c-4f3a-9e2b-6a7c5d4e3f22";

function query(search: string): ReturnType<typeof parseDealListQuery> {
  return parseDealListQuery(new URLSearchParams(search));
}

describe("parseDealListQuery", () => {
  test("no parameters gives the first hundred deals without filters", () => {
    expect(query("")).toEqual({ ok: true, value: { start: 0, limit: 100, customFields: {} } });
  });

  test("collects built-in filters, paging and prefixed custom field filters", () => {
    expect(
      query(
        `personId=${UUID_A}&orgId=${UUID_B}&status=won&start=5&limit=10&customFields.status=x&customFields.odoo_order_id=SO-1`,
      ),
    ).toEqual({
      ok: true,
      value: {
        personId: UUID_A,
        orgId: UUID_B,
        status: "won",
        start: 5,
        limit: 10,
        customFields: { status: "x", odoo_order_id: "SO-1" },
      },
    });
  });

  test.each([
    ["an unknown parameter", "odoo_order_id=SO-1"],
    ["a malformed person id", "personId=nope"],
    ["an unknown status", "status=archived"],
    ["a limit over 500", "limit=501"],
    ["a negative start", "start=-1"],
    ["an empty built-in value", "start="],
    ["an empty custom field value", "customFields.odoo_order_id="],
    ["a NUL character in a custom field value", "customFields.odoo_order_id=%00"],
    ["the same custom field twice", "customFields.a=1&customFields.a=1"],
    ["the same built-in filter twice", "status=won&status=lost"],
  ])("refuses %s with E_API_005", (_name, search) => {
    const parsed = query(search);
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) expect(parsed.error.id).toBe("E_API_005");
  });
});

describe("deal bodies", () => {
  test.each(["ownerId", "labels", "status", "visibilityGroupId"])("create refuses %s", (field) => {
    const body = { title: "A", pipelineId: UUID_A, stageId: UUID_B };
    expect(apiDealCreateInput.safeParse(body).success).toBe(true);
    expect(apiDealCreateInput.safeParse({ ...body, [field]: "x" }).success).toBe(false);
  });

  test.each([
    "ownerId",
    "labels",
    "pipelineId",
    "expectedUpdatedAt",
  ])("patch refuses %s", (field) => {
    expect(apiDealPatchInput.safeParse({ [field]: "x" }).success).toBe(false);
  });

  test("a lost reason is only accepted together with status lost", () => {
    expect(apiDealPatchInput.safeParse({ lostReason: "Price" }).success).toBe(false);
    expect(apiDealPatchInput.safeParse({ status: "won", lostReasonId: UUID_A }).success).toBe(
      false,
    );
    expect(apiDealPatchInput.safeParse({ status: "lost", lostReasonName: "Price" }).success).toBe(
      true,
    );
  });
});
