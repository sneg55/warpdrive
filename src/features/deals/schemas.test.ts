import { expect, it } from "vitest";
import { dealCreateInput, dealUpdateInput } from "./schemas";

const base = {
  title: "Deal",
  pipelineId: "11111111-1111-4111-8111-111111111111",
  stageId: "22222222-2222-4222-8222-222222222222",
};

it("labels accepts valid keys and dedupes", () => {
  const r = dealCreateInput.parse({ ...base, labels: ["hot", "hot", "warm"] });
  expect(r.labels).toEqual(["hot", "warm"]);
});

it("labels defaults to an empty array and accepts any catalog name (validated by the UI catalog)", () => {
  expect(dealCreateInput.parse(base).labels).toEqual([]);
  expect(dealCreateInput.parse({ ...base, labels: ["Enterprise"] }).labels).toEqual(["Enterprise"]);
  expect(dealCreateInput.safeParse({ ...base, labels: [""] }).success).toBe(false);
});

it("sourceChannel accepts a known key, rejects unknown, defaults null", () => {
  expect(dealCreateInput.parse({ ...base, sourceChannel: "web_form" }).sourceChannel).toBe(
    "web_form",
  );
  expect(dealCreateInput.safeParse({ ...base, sourceChannel: "nope" }).success).toBe(false);
  expect(dealCreateInput.parse(base).sourceChannel).toBeNull();
});

it("update refuses a value the column cannot hold", () => {
  const update = {
    dealId: "11111111-1111-4111-8111-111111111111",
    expectedUpdatedAt: "2026-01-01T00:00:00.000Z",
  };
  expect(dealUpdateInput.safeParse({ ...update, value: 999_999_999_999.99 }).success).toBe(true);
  expect(dealUpdateInput.safeParse({ ...update, value: 1_000_000_000_000 }).success).toBe(false);
});
