import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, test } from "vitest";
import { leadCreateInput } from "@/features/leads/schemas";

const API_DOC = fileURLToPath(new URL("../../../docs/api.md", import.meta.url));
const LEAD_HEADING = "### Create a lead";
const JSON_FENCE = /```json\n([\s\S]*?)```/;

function leadRequestExample(): unknown {
  const markdown = readFileSync(API_DOC, "utf8");
  const section = markdown.split(LEAD_HEADING)[1]?.split("\n### ")[0] ?? "";
  return JSON.parse(JSON_FENCE.exec(section)?.[1] ?? "null");
}

describe("docs/api.md examples", () => {
  test("the lead request example is a valid leadCreateInput body", () => {
    const result = leadCreateInput.safeParse(leadRequestExample());
    expect(result.success).toBe(true);
  });

  test("the lead request example omits the owner and visibility fields to show the defaults", () => {
    const example = leadRequestExample();
    expect(example).not.toHaveProperty("ownerId");
    expect(example).not.toHaveProperty("visibilityGroupId");
  });
});
