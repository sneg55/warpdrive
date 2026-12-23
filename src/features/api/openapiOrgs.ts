import "./zodOpenApi";
import type { OpenAPIRegistry } from "@asteasolutions/zod-to-openapi";
import { z } from "zod";
import { type ErrorResponses, jsonContent } from "./openapiShared";
import { apiOrgCreateInput, apiOrgListInput, apiOrgPatchInput } from "./orgsSchemas";

const orgRead = z.object({
  id: z.string().uuid(),
  name: z.string(),
  address: z.record(z.string(), z.unknown()).nullable(),
  domain: z.string().nullable(),
  industry: z.string().nullable(),
  employeeCount: z.number().int().nullable(),
  annualRevenue: z.string().nullable(),
  linkedinUrl: z.string().nullable(),
  ownerId: z.string().uuid(),
  visibilityLevel: z.string(),
  visibilityGroupId: z.string().uuid().nullable(),
  visibleToUserIds: z.array(z.string().uuid()),
  labels: z.array(z.string()),
  customFields: z.record(z.string(), z.unknown()),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});

export function registerOrgPaths(
  registry: OpenAPIRegistry,
  errorRef: z.ZodType,
  commonErrors: ErrorResponses,
): void {
  const orgRef = registry.register("Organization", orgRead);
  const createOrgRef = registry.register("OrgCreate", apiOrgCreateInput);
  const updateOrgRef = registry.register("OrgUpdate", apiOrgPatchInput);
  const orgListQueryRef = registry.register("OrgListQuery", apiOrgListInput);

  registry.registerPath({
    method: "post",
    path: "/api/v1/organizations",
    summary: "Create an organization",
    description:
      "Creates an organization as the bound user, using the same validation as the UI. Duplicates are never rejected; dedupe with the name lookup first.",
    request: {
      body: {
        required: true,
        content: jsonContent(createOrgRef, { name: "Acme GmbH" }),
      },
    },
    responses: {
      "201": {
        description: "The created organization",
        content: jsonContent(orgRef),
      },
      "400": {
        description: "Input invalid, malformed JSON body, or wrong media type",
        content: jsonContent(errorRef),
      },
      "413": {
        description: "The request body is over the size limit",
        content: jsonContent(errorRef),
      },
      "415": {
        description: "Content-Type must be application/json",
        content: jsonContent(errorRef),
      },
      ...commonErrors,
    },
  });

  registry.registerPath({
    method: "get",
    path: "/api/v1/organizations",
    summary: "Find organizations by name",
    description:
      "Case-insensitive substring lookup on the name: exact matches first, then prefixes, then other substrings, alphabetical within each tier. start and limit paginate after the ordering. Unknown query parameters are rejected.",
    request: { query: orgListQueryRef },
    responses: {
      "200": {
        description: "Matching organizations visible to the bound user, ordered in tiers",
        content: jsonContent(z.array(orgRef)),
      },
      "400": {
        description:
          "Missing or invalid name, or an unknown query parameter, or bad start or limit",
        content: jsonContent(errorRef),
      },
      ...commonErrors,
    },
  });

  registry.registerPath({
    method: "patch",
    path: "/api/v1/organizations/{id}",
    summary: "Update an organization",
    description:
      "Partial update: only the fields sent are written, each replacing its whole value. Sending customFields replaces the entire map, sending labels replaces the entire set. ownerId needs the owner-transfer capability and is silently ignored without it. A missing, deleted, or invisible organization answers the same 404.",
    request: {
      params: z.object({ id: z.string().uuid() }),
      body: {
        required: true,
        content: jsonContent(updateOrgRef, { name: "Acme GmbH AG" }),
      },
    },
    responses: {
      "200": {
        description: "The updated organization",
        content: jsonContent(orgRef),
      },
      "400": {
        description: "Input invalid, malformed JSON body, or wrong media type",
        content: jsonContent(errorRef),
      },
      "404": {
        description:
          "The organization does not exist, is deleted, or is not visible, or the owner transfer target is unknown",
        content: jsonContent(errorRef),
      },
      "413": {
        description: "The request body is over the size limit",
        content: jsonContent(errorRef),
      },
      "415": {
        description: "Content-Type must be application/json",
        content: jsonContent(errorRef),
      },
      ...commonErrors,
    },
  });
}
