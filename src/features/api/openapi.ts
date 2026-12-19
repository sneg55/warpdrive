import "./zodOpenApi";
import {
  OpenAPIRegistry,
  OpenApiGeneratorV31,
  type ZodContentObject,
} from "@asteasolutions/zod-to-openapi";
import { z } from "zod";
import { personCreateInput } from "@/features/contacts/schemas";
import { leadCreateInput } from "@/features/leads/schemas";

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

function jsonContent(schema: z.ZodType, example?: unknown): ZodContentObject {
  if (example === undefined) return { "application/json": { schema } };
  return { "application/json": { schema, example } };
}

export function buildOpenApiDocument() {
  const registry = new OpenAPIRegistry();
  const errorRef = registry.register("ErrorBody", errorBody);
  const personRef = registry.register("Person", personRead);
  const leadRef = registry.register("Lead", leadRead);
  const invisibleRef = registry.register("LeadCreatedInvisible", leadCreatedInvisible);
  const createPersonRef = registry.register("PersonCreate", personCreateInput);
  const createLeadRef = registry.register("LeadCreate", leadCreateBody);
  const emailQueryRef = registry.register("EmailQuery", emailQuery);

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
