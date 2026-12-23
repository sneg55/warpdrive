import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, test } from "vitest";
import { leadCreateInput } from "@/features/leads/schemas";
import { apiDealCreateInput, apiDealPatchInput } from "./dealsSchemas";
import { apiOrgCreateInput, apiOrgPatchInput } from "./orgsSchemas";

const API_DOC = fileURLToPath(new URL("../../../docs/api.md", import.meta.url));
const LEAD_HEADING = "### Create a lead";
const DEAL_CREATE_HEADING = "#### Create a deal";
const DEAL_PATCH_HEADING = "#### Update, move or close a deal";
const ORG_CREATE_HEADING = "#### Create an organization";
const ORG_PATCH_HEADING = "#### Update an organization";
const JSON_FENCE = /```json\n([\s\S]*?)```/;

function requestExample(heading: string): unknown {
  const markdown = readFileSync(API_DOC, "utf8");
  const section = markdown.split(heading)[1]?.split(/\n#{2,4} /)[0] ?? "";
  return JSON.parse(JSON_FENCE.exec(section)?.[1] ?? "null");
}

describe("docs/api.md examples", () => {
  test("the lead request example is a valid leadCreateInput body", () => {
    const result = leadCreateInput.safeParse(requestExample(LEAD_HEADING));
    expect(result.success).toBe(true);
  });

  test("the lead request example omits the owner and visibility fields to show the defaults", () => {
    const example = requestExample(LEAD_HEADING);
    expect(example).not.toHaveProperty("ownerId");
    expect(example).not.toHaveProperty("visibilityGroupId");
  });

  test("the deal request examples are valid bodies", () => {
    expect(apiDealCreateInput.safeParse(requestExample(DEAL_CREATE_HEADING)).success).toBe(true);
    expect(apiDealPatchInput.safeParse(requestExample(DEAL_PATCH_HEADING)).success).toBe(true);
  });

  test("the organization request examples are valid bodies", () => {
    expect(apiOrgCreateInput.safeParse(requestExample(ORG_CREATE_HEADING)).success).toBe(true);
    expect(apiOrgPatchInput.safeParse(requestExample(ORG_PATCH_HEADING)).success).toBe(true);
  });
});
