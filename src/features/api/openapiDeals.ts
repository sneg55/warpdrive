import "./zodOpenApi";
import type { OpenAPIRegistry } from "@asteasolutions/zod-to-openapi";
import { z } from "zod";
import { DEAL_STATUS } from "@/constants/dealStatus";
import { apiDealCreateInput, apiDealListInput, apiDealPatchInput } from "./dealsSchemas";
import { type ErrorResponses, jsonContent } from "./openapiShared";

const EXAMPLE_PIPELINE_ID = "3f0c7d7e-6f1a-4a51-9d52-0b8f2a1c9e10";
const EXAMPLE_STAGE_ID = "7d4b2a9e-1c3f-4e8a-8b7d-2f6e5a4c3b21";

const idParams = z.object({ id: z.string().uuid() });

const pipelineRead = z.object({ id: z.string().uuid(), name: z.string() });

const stageRead = z.object({ id: z.string().uuid(), name: z.string(), position: z.number().int() });

const lostReasonsRead = z.object({
  requiresLostReason: z.boolean(),
  lostReasons: z.array(z.object({ id: z.string().uuid(), name: z.string() })),
});

const dealRead = z.object({
  id: z.string().uuid(),
  title: z.string(),
  value: z.string().nullable(),
  status: z.enum(DEAL_STATUS),
  pipelineId: z.string().uuid(),
  stageId: z.string().uuid(),
  personId: z.string().uuid().nullable(),
  orgId: z.string().uuid().nullable(),
  ownerId: z.string().uuid(),
  expectedCloseDate: z.string().nullable(),
  wonTime: z.string().datetime().nullable(),
  lostTime: z.string().datetime().nullable(),
  lostReasonId: z.string().uuid().nullable(),
  lostReason: z.string().nullable(),
  customFields: z.record(z.string(), z.unknown()),
  archivedAt: z.string().datetime().nullable(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});

const dealCreatedInvisible = z.object({ created: z.literal(true) });

const dealsListQuery = apiDealListInput.extend({
  customFields: z
    .record(z.string(), z.string())
    .optional()
    .openapi({
      description:
        "Exact, case-sensitive filters on active text custom fields. Each one is its own query parameter named customFields.<key>, for example customFields.odoo_order_id=SO-2026-00417. The keys differ per workspace. Several filters combine with AND.",
      example: { "customFields.odoo_order_id": "SO-2026-00417" },
      param: { style: "form", explode: true },
    }),
});

export function registerDealPaths(
  registry: OpenAPIRegistry,
  errorRef: z.ZodType,
  commonErrors: ErrorResponses,
): void {
  const pipelineRef = registry.register("Pipeline", pipelineRead);
  const stageRef = registry.register("Stage", stageRead);
  const lostReasonsRef = registry.register("LostReasons", lostReasonsRead);
  const dealRef = registry.register("Deal", dealRead);
  const invisibleRef = registry.register("DealCreatedInvisible", dealCreatedInvisible);
  const createRef = registry.register("DealCreate", apiDealCreateInput);
  const patchRef = registry.register("DealPatch", apiDealPatchInput);
  const listQueryRef = registry.register("DealsListQuery", dealsListQuery);

  const failure = (description: string) => ({ description, content: jsonContent(errorRef) });
  const bodyErrors = {
    "413": failure("The request body is over the size limit"),
    "415": failure("Content-Type must be application/json"),
    ...commonErrors,
  };

  registry.registerPath({
    method: "get",
    path: "/api/v1/pipelines",
    summary: "List pipelines",
    description: "The active pipelines the bound user can see.",
    responses: {
      "200": { description: "Pipelines", content: jsonContent(z.array(pipelineRef)) },
      ...commonErrors,
    },
  });

  registry.registerPath({
    method: "get",
    path: "/api/v1/pipelines/{id}/stages",
    summary: "List the stages of a pipeline",
    description: "The stages in board order.",
    request: { params: idParams },
    responses: {
      "200": { description: "Stages in board order", content: jsonContent(z.array(stageRef)) },
      "404": failure("The pipeline does not exist, is archived, or is not visible"),
      ...commonErrors,
    },
  });

  registry.registerPath({
    method: "get",
    path: "/api/v1/lost-reasons",
    summary: "List lost reasons",
    description: "The active lost reasons, and whether the workspace requires one to lose a deal.",
    responses: {
      "200": { description: "Lost reasons", content: jsonContent(lostReasonsRef) },
      ...commonErrors,
    },
  });

  registry.registerPath({
    method: "get",
    path: "/api/v1/deals",
    summary: "List deals",
    description:
      "Deals visible to the bound user, newest first, without archived deals. Filters combine with AND. A filter that is unknown, empty or repeated answers 400.",
    request: { query: listQueryRef },
    responses: {
      "200": { description: "Matching deals", content: jsonContent(z.array(dealRef)) },
      "400": failure("Unknown, empty, repeated or invalid query parameter"),
      ...commonErrors,
    },
  });

  registry.registerPath({
    method: "post",
    path: "/api/v1/deals",
    summary: "Create a deal",
    description:
      "Creates an open deal owned by the bound user. When the created deal is not visible to the bound user, the response is { created: true }.",
    request: {
      body: {
        required: true,
        content: jsonContent(createRef, {
          title: "Acme retrofit",
          pipelineId: EXAMPLE_PIPELINE_ID,
          stageId: EXAMPLE_STAGE_ID,
          value: 12000,
        }),
      },
    },
    responses: {
      "201": {
        description: "The created deal, or { created: true } when not visible to the bound user",
        content: jsonContent(z.union([dealRef, invisibleRef])),
      },
      "400": failure(
        "Input invalid, stage outside the pipeline, unknown or invalid custom field, or malformed JSON body",
      ),
      "404": failure("A referenced person or organization is not visible to the bound user"),
      ...bodyErrors,
    },
  });

  registry.registerPath({
    method: "get",
    path: "/api/v1/deals/{id}",
    summary: "Read one deal",
    description: "A missing, deleted, or invisible deal all answer the same 404.",
    request: { params: idParams },
    responses: {
      "200": { description: "The deal", content: jsonContent(dealRef) },
      "404": failure("The deal does not exist, is deleted, or is not visible"),
      ...commonErrors,
    },
  });

  registry.registerPath({
    method: "patch",
    path: "/api/v1/deals/{id}",
    summary: "Update, move or close a deal",
    description:
      "Changes only the fields sent, all or nothing. A new stageId puts the deal at the bottom of that stage. A stage of another pipeline is refused unless pipelineId names that pipeline, which moves the deal there. Repeating won or lost keeps the original close time.",
    request: {
      params: idParams,
      body: {
        required: true,
        content: jsonContent(patchRef, {
          stageId: EXAMPLE_STAGE_ID,
          status: "won",
          value: 11850,
          customFields: { odoo_order_id: "SO-2026-00417" },
        }),
      },
    },
    responses: {
      "200": { description: "The updated deal", content: jsonContent(dealRef) },
      "400": failure(
        "Input invalid, stage outside the deal's or the named pipeline, lost reason missing or unknown, unknown or invalid custom field, or malformed JSON body",
      ),
      "404": failure("The deal, or a referenced pipeline, person or organization, is not visible"),
      "409": failure("A won or lost deal cannot be reopened or switched to the other outcome"),
      ...bodyErrors,
    },
  });
}
