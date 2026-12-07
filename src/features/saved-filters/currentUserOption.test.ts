import { describe, expect, it } from "vitest";
import { dealFilterFields } from "@/features/deals/dealFilterCatalog";
import { describeRows } from "@/features/deals/describeFilter";
import { withCurrentUserOption } from "./currentUserOption";

describe("withCurrentUserOption", () => {
  it("puts Me first with the value me", () => {
    expect(withCurrentUserOption([{ value: "u1", label: "Ada" }])).toEqual([
      { value: "me", label: "Me" },
      { value: "u1", label: "Ada" },
    ]);
  });
});

describe("deal owner picker", () => {
  it("lists Me first and labels a me condition as Me", () => {
    const fields = dealFilterFields({ owners: [{ id: "u1", name: "Ada" }] });
    const owner = fields.find((f) => f.field === "ownerId");
    expect(owner?.input).toMatchObject({
      kind: "select",
      options: [
        { value: "me", label: "Me" },
        { value: "u1", label: "Ada" },
      ],
    });
    const rows = [{ field: "ownerId", op: "eq", value: "me" }];
    expect(describeRows(rows, fields)).toBe("Owner is Me");
  });
});
