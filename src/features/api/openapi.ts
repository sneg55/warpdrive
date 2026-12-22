import "./zodOpenApi";
import { OpenAPIRegistry, OpenApiGeneratorV31 } from "@asteasolutions/zod-to-openapi";
import { z } from "zod";
import { orgCreateInput, orgUpdateInput, personCreateInput } from "@/features/contacts/schemas";
import { leadCreateInput } from "@/features/leads/schemas";
import { registerDealPaths } from "./openapiDeals";
import { jsonContent } from "./openapiShared";

const contactPoint = z.object({
  label: z.string(),
  value: z.string(),
  primary: z.boolean(),
});

const personRead = z.object({
  id: z.string().uuid(),
  name: z.string(),
  firstName: z.string().nullable(),
  lastName: z.string().nullable(),
  primaryEmail: z.string().nullable(),
  emails: z.array(contactPoint),
  phones: z.array(contactPoint),
  orgId: z.string().uuid().nullable(),
  ownerId: z.string().uuid(),
  visibilityLevel: z.string(),
  visibilityGroupId: z.string().uuid().nullable(),
  labels: z.array(z.string()),
  customFields: z.record(z.string(), z.unknown()),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});

const leadRead = z.object({
  id: z.string().uuid(),
  title: z.string(),
  value: z.string().nullable(),
  personId: z.string().uuid().nullable(),
  orgId: z.string().uuid().nullable(),
  ownerId: z.string().uuid(),
  expectedCloseDate: z.string().nullable(),
  labels: z.array(z.string()),
  customFields: z.record(z.string(), z.unknown()),
  sourceChannel: z.string().nullable(),
  sourceChannelId: z.string().nullable(),
  sourceOrigin: z.string(),
  archivedAt: z.string().datetime().nullable(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});

const leadCreatedInvisible = z.object({ created: z.literal(true) });

const noteRead = z.object({
  id: z.string().uuid(),
  entityType: z.enum(["deal", "person", "organization", "lead"]),
  entityId: z.string().uuid(),
  body: z.string(),
  pinned: z.boolean(),
  authorId: z.string().uuid(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});

const noteParentFields = {
  personId: z.string().uuid().optional(),
  dealId: z.string().uuid().optional(),
  orgId: z.string().uuid().optional(),
  leadId: z.string().uuid().optional(),
};

const noteCreateBody = z
  .strictObject({
    ...noteParentFields,
    body: z.string().min(1).max(50_000),
    pinned: z.boolean().optional(),
  })
  .superRefine((v, ctx) => {
    const given = [v.personId, v.dealId, v.orgId, v.leadId].filter((x) => x !== undefined);
    if (given.length !== 1) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "exactly one of personId, dealId, orgId or leadId is required",
      });
    }
  });

const noteUpdateBody = z.strictObject({
  body: z.string().min(1).max(50_000),
  pinned: z.boolean().optional(),
});

const notesListQuery = z.strictObject({
  ...noteParentFields,
  start: z.coerce.number().int().min(0).optional(),
  limit: z.coerce.number().int().min(1).max(500).optional(),
});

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

const orgCreateBody = orgCreateInput;

const orgUpdateBody = orgUpdateInput.omit({ id: true });

const orgListQuery = z.strictObject({
  name: z.string().trim().min(1).max(255),
  start: z.coerce.number().int().min(0).optional(),
  limit: z.coerce.number().int().min(1).max(500).optional(),
});

const errorBody = z.object({
  ok: z.literal(false),
  error: z.object({
    id: z.string(),
    message: z.string(),
  }),
});

const emailQuery = z.object({
  email: z.string().trim().min(1).max(320).email(),
});

const leadCreateBody = leadCreateInput.extend({
  sourceOrigin: z.string().max(60).default("api"),
});

export function buildOpenApiDocument() {
  const registry = new OpenAPIRegistry();
  const errorRef = registry.register("ErrorBody", errorBody);
  const personRef = registry.register("Person", personRead);
  const leadRef = registry.register("Lead", leadRead);
  const invisibleRef = registry.register("LeadCreatedInvisible", leadCreatedInvisible);
  const createPersonRef = registry.register("PersonCreate", personCreateInput);
  const createLeadRef = registry.register("LeadCreate", leadCreateBody);
  const emailQueryRef = registry.register("EmailQuery", emailQuery);
  const noteRef = registry.register("Note", noteRead);
  const createNoteRef = registry.register("NoteCreate", noteCreateBody);
  const updateNoteRef = registry.register("NoteUpdate", noteUpdateBody);
  const notesListQueryRef = registry.register("NotesListQuery", notesListQuery);
  const orgRef = registry.register("Organization", orgRead);
  const createOrgRef = registry.register("OrgCreate", orgCreateBody);
  const updateOrgRef = registry.register("OrgUpdate", orgUpdateBody);
  const orgListQueryRef = registry.register("OrgListQuery", orgListQuery);

  registry.registerComponent("securitySchemes", "ApiTokenHeader", {
    type: "apiKey",
    in: "header",
    name: "x-api-token",
    description:
      "The same API token is also accepted as an Authorization: Bearer header outside Swagger UI.",
  });

  const authErrors = {
    "401": {
      description: "API token missing, unknown, malformed, revoked, or its user disabled",
      content: jsonContent(errorRef),
    },
    "403": {
      description: "The token lacks the route scope, or the bound user may not perform the action",
      content: jsonContent(errorRef),
    },
  };

  const serverErrors = {
    "500": {
      description: "Unexpected server error",
      content: jsonContent(errorRef),
    },
    "504": {
      description: "The request timed out",
      content: jsonContent(errorRef),
    },
  };

  registry.registerPath({
    method: "post",
    path: "/api/v1/persons",
    summary: "Create a person",
    description: "Creates a person as the bound user, using the same validation as the UI.",
    request: {
      body: {
        required: true,
        content: jsonContent(createPersonRef, {
          name: "Jane Doe",
          emails: [{ label: "work", value: "jane@example.com" }],
        }),
      },
    },
    responses: {
      "201": {
        description: "The created person",
        content: jsonContent(personRef),
      },
      "400": {
        description: "Input invalid, malformed JSON body, or wrong media type",
        content: jsonContent(errorRef),
      },
      "404": {
        description: "The referenced organization is not visible to the bound user",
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
      ...authErrors,
      ...serverErrors,
    },
  });

  registry.registerPath({
    method: "get",
    path: "/api/v1/persons",
    summary: "Find persons by email",
    description: "Case-insensitive, trimmed email lookup; an array, empty when no match.",
    request: { query: emailQueryRef },
    responses: {
      "200": {
        description: "Matching persons visible to the bound user",
        content: jsonContent(z.array(personRef)),
      },
      "400": {
        description: "Missing or invalid email query parameter",
        content: jsonContent(errorRef),
      },
      ...authErrors,
      ...serverErrors,
    },
  });

  registry.registerPath({
    method: "post",
    path: "/api/v1/leads",
    summary: "Create a lead",
    description:
      "Creates a lead as the bound user. sourceOrigin defaults to api on this endpoint. When the created lead is not visible to the bound user, the response is { created: true }.",
    request: {
      body: {
        required: true,
        content: jsonContent(createLeadRef, { title: "Contact form: Jane Doe" }),
      },
    },
    responses: {
      "201": {
        description: "The created lead, or { created: true } when not visible to the bound user",
        content: jsonContent(z.union([leadRef, invisibleRef])),
      },
      "400": {
        description: "Input invalid, malformed JSON body, or wrong media type",
        content: jsonContent(errorRef),
      },
      "404": {
        description: "A referenced person or organization is not visible to the bound user",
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
      ...authErrors,
      ...serverErrors,
    },
  });

  registry.registerPath({
    method: "get",
    path: "/api/v1/notes",
    summary: "List notes on one parent record",
    description:
      "Exactly one parent query (personId, dealId, orgId or leadId) is required. Pinned notes come first, then newest first. The parent must be visible to the bound user.",
    request: { query: notesListQueryRef },
    responses: {
      "200": {
        description: "Notes on the parent record",
        content: jsonContent(z.array(noteRef)),
      },
      "400": {
        description: "Missing or multiple parent query parameters, or invalid start or limit",
        content: jsonContent(errorRef),
      },
      "404": {
        description: "The parent record is not visible to the bound user",
        content: jsonContent(errorRef),
      },
      ...authErrors,
      ...serverErrors,
    },
  });

  registry.registerPath({
    method: "post",
    path: "/api/v1/notes",
    summary: "Create a note",
    description:
      "Creates a plain-text note on exactly one parent record as the bound user. Mentions in the body notify the mentioned users like the UI does.",
    request: {
      body: {
        required: true,
        content: jsonContent(createNoteRef, {
          personId: "b15f0e64-8d1c-4f3a-9e2b-6a7c5d4e3f21",
          body: "Contact form\nemail: jane@example.com\nmessage: Please contact me.",
          pinned: false,
        }),
      },
    },
    responses: {
      "201": {
        description: "The created note",
        content: jsonContent(noteRef),
      },
      "400": {
        description:
          "Input invalid (no or several parents, empty or too long body), malformed JSON body, or wrong media type",
        content: jsonContent(errorRef),
      },
      "404": {
        description: "The parent record is not visible to the bound user",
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
      ...authErrors,
      ...serverErrors,
    },
  });

  registry.registerPath({
    method: "get",
    path: "/api/v1/notes/{id}",
    summary: "Read one note",
    description:
      "A missing, deleted, or invisible note all answer the same 404 so tokens cannot probe for note ids.",
    request: { params: z.object({ id: z.string().uuid() }) },
    responses: {
      "200": {
        description: "The note",
        content: jsonContent(noteRef),
      },
      "404": {
        description: "The note does not exist, is deleted, or its parent is not visible",
        content: jsonContent(errorRef),
      },
      ...authErrors,
      ...serverErrors,
    },
  });

  registry.registerPath({
    method: "put",
    path: "/api/v1/notes/{id}",
    summary: "Update a note",
    description:
      "Writes body and pinned in one update. Omitting pinned leaves the pin unchanged. The parent cannot be changed; sending a parent field answers 400. Mentions added by the edit notify only newly mentioned users.",
    request: {
      params: z.object({ id: z.string().uuid() }),
      body: {
        required: true,
        content: jsonContent(updateNoteRef, { body: "Corrected text", pinned: true }),
      },
    },
    responses: {
      "200": {
        description: "The updated note",
        content: jsonContent(noteRef),
      },
      "400": {
        description:
          "Input invalid (empty or too long body, or a parent field sent on PUT), malformed JSON body, or wrong media type",
        content: jsonContent(errorRef),
      },
      "404": {
        description: "The note does not exist, is deleted, or its parent is not visible",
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
      ...authErrors,
      ...serverErrors,
    },
  });

  registerDealPaths(registry, errorRef, { ...authErrors, ...serverErrors });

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
      ...authErrors,
      ...serverErrors,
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
      ...authErrors,
      ...serverErrors,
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
      ...authErrors,
      ...serverErrors,
    },
  });

  const generator = new OpenApiGeneratorV31(registry.definitions);
  return generator.generateDocument({
    openapi: "3.1.0",
    info: {
      title: "Warpdrive HTTP API",
      version: "1.0.0",
      description:
        "Script-facing JSON API under /api/v1. Authenticate with an API token in x-api-token or Authorization: Bearer.",
    },
    security: [{ ApiTokenHeader: [] }],
  });
}

export function serializeOpenApiDocument(doc: object): string {
  return `${JSON.stringify(doc, null, 2)}\n`;
}
