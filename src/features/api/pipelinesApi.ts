import { AppError, ERROR_IDS } from "@/constants/errorIds";
import type { Db } from "@/db/client";
import { toRefActor } from "@/features/contacts/actorAdapters";
import { readLostReasonPolicy } from "@/features/deals/lostReasonPolicy";
import { listVisiblePipelines } from "@/features/pipelines/pipelineRouter";
import { authorizeApiRequest } from "./authorize";
import { withApiBoundary } from "./boundary";
import { apiErrorResponse, apiJsonResponse } from "./http";

async function getPipelinesRequest(
  db: Db,
  request: Request,
  signal: AbortSignal,
): Promise<Response> {
  const auth = await authorizeApiRequest(db, request, "read", signal);
  if (!auth.ok) return apiErrorResponse(auth.error);
  const pipelines = await listVisiblePipelines(db, toRefActor(auth.value), signal);
  return apiJsonResponse(
    pipelines.map(({ id, name }) => ({ id, name })),
    200,
  );
}

async function getPipelineStagesRequest(
  db: Db,
  request: Request,
  signal: AbortSignal,
  pipelineId: string,
): Promise<Response> {
  const auth = await authorizeApiRequest(db, request, "read", signal);
  if (!auth.ok) return apiErrorResponse(auth.error);
  const pipelines = await listVisiblePipelines(db, toRefActor(auth.value), signal);
  const pipeline = pipelines.find(({ id }) => id === pipelineId.toLowerCase());
  if (pipeline === undefined) {
    return apiErrorResponse(new AppError(ERROR_IDS.PIPELINE_NOT_FOUND, "pipeline not found"));
  }
  return apiJsonResponse(
    pipeline.stages.map(({ id, name, order }) => ({ id, name, position: order })),
    200,
  );
}

async function getLostReasonsRequest(
  db: Db,
  request: Request,
  signal: AbortSignal,
): Promise<Response> {
  const auth = await authorizeApiRequest(db, request, "read", signal);
  if (!auth.ok) return apiErrorResponse(auth.error);
  const policy = await readLostReasonPolicy(db, signal);
  return apiJsonResponse({ requiresLostReason: policy.required, lostReasons: policy.options }, 200);
}

export async function getPipelines(
  db: Db,
  request: Request,
  signal: AbortSignal,
): Promise<Response> {
  return withApiBoundary(
    "getPipelines",
    "api",
    () => getPipelinesRequest(db, request, signal),
    request.signal,
  );
}

export async function getPipelineStages(
  db: Db,
  request: Request,
  signal: AbortSignal,
  pipelineId: string,
): Promise<Response> {
  return withApiBoundary(
    "getPipelineStages",
    "api",
    () => getPipelineStagesRequest(db, request, signal, pipelineId),
    request.signal,
  );
}

export async function getLostReasons(
  db: Db,
  request: Request,
  signal: AbortSignal,
): Promise<Response> {
  return withApiBoundary(
    "getLostReasons",
    "api",
    () => getLostReasonsRequest(db, request, signal),
    request.signal,
  );
}
