import { z } from "zod";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import type { Db } from "@/db/client";
import type { deals } from "@/db/schema";
import { toRefActor } from "@/features/contacts/actorAdapters";
import { listDefs } from "@/features/custom-fields/defsRepo";
import {
  type CreatedDeal,
  createDealWithVisibilityFromParsed,
} from "@/features/deals/createdVisibility";
import { validateDealCustomFieldsPartial } from "@/features/deals/dealCustomFieldsValidation";
import { notifyOnDealMove, notifyOnDealUpdate } from "@/features/deals/notifyHelpers";
import { type PatchedDeal, patchDealAtomically } from "@/features/deals/patchDeal";
import { dealCreateInput } from "@/features/deals/schemas";
import { findVisibleDeal, listVisibleDeals } from "@/features/deals/visibleDeals";
import { SIG } from "@/features/identity/actions/sig";
import { buildEntityCreateSession } from "@/server/actorContext";
import { guardWrite } from "@/server/guardWrite";
import { err, ok, type Result } from "@/types/result";
import { authorizeApiRequest } from "./authorize";
import { withApiBoundary } from "./boundary";
import {
  apiDealCreateInput,
  apiDealPatchInput,
  CUSTOM_FIELD_FILTER_PREFIX,
  parseDealListQuery,
} from "./dealsSchemas";
import { apiErrorResponse, apiJsonResponse } from "./http";
import { firstIssueMessage, readJsonBody } from "./request";

type DealRow = typeof deals.$inferSelect;

function toDealRecord(deal: DealRow) {
  return {
    id: deal.id,
    title: deal.title,
    value: deal.value,
    status: deal.status,
    pipelineId: deal.pipelineId,
    stageId: deal.stageId,
    personId: deal.personId,
    orgId: deal.orgId,
    ownerId: deal.ownerId,
    expectedCloseDate: deal.expectedCloseDate,
    wonTime: deal.wonTime,
    lostTime: deal.lostTime,
    lostReasonId: deal.lostReasonId,
    lostReason: deal.lostReason,
    customFields: deal.customFields,
    archivedAt: deal.archivedAt,
    createdAt: deal.createdAt,
    updatedAt: deal.updatedAt,
  };
}

function isDealId(value: string): boolean {
  return z.string().uuid().safeParse(value).success;
}

function dealNotFound(dealId: string): AppError {
  return new AppError(ERROR_IDS.DEAL_NOT_FOUND, "deal not found", { dealId });
}

async function checkCustomFieldFilters(
  db: Db,
  filters: Record<string, string>,
  signal: AbortSignal,
): Promise<Result<void, AppError>> {
  const keys = Object.keys(filters);
  if (keys.length === 0) return ok(undefined);
  const defs = await listDefs(db, "deal", {}, signal);
  const textKeys = new Set(defs.filter((def) => def.type === "text").map((def) => def.key));
  const refused = keys.find((key) => !textKeys.has(key));
  if (refused === undefined) return ok(undefined);
  return err(
    new AppError(
      ERROR_IDS.API_QUERY_INVALID,
      `${CUSTOM_FIELD_FILTER_PREFIX}${refused}: not an active text custom field on deals`,
    ),
  );
}

async function getDealsRequest(db: Db, request: Request, signal: AbortSignal): Promise<Response> {
  const auth = await authorizeApiRequest(db, request, "read", signal);
  if (!auth.ok) return apiErrorResponse(auth.error);
  const query = parseDealListQuery(new URL(request.url).searchParams);
  if (!query.ok) return apiErrorResponse(query.error);
  const filters = await checkCustomFieldFilters(db, query.value.customFields, signal);
  if (!filters.ok) return apiErrorResponse(filters.error);
  const rows = await listVisibleDeals(db, toRefActor(auth.value), query.value, signal);
  return apiJsonResponse(rows.map(toDealRecord), 200);
}

async function getDealRequest(
  db: Db,
  request: Request,
  signal: AbortSignal,
  dealId: string,
): Promise<Response> {
  const auth = await authorizeApiRequest(db, request, "read", signal);
  if (!auth.ok) return apiErrorResponse(auth.error);
  if (!isDealId(dealId)) return apiErrorResponse(dealNotFound(dealId));
  const deal = await findVisibleDeal(db, toRefActor(auth.value), dealId, signal);
  if (deal === null) return apiErrorResponse(dealNotFound(dealId));
  return apiJsonResponse(toDealRecord(deal), 200);
}

export function createdDealResponse(created: CreatedDeal): Response {
  return apiJsonResponse(created.visible ? toDealRecord(created.deal) : { created: true }, 201);
}

async function postDealsRequest(db: Db, request: Request, signal: AbortSignal): Promise<Response> {
  const auth = await authorizeApiRequest(db, request, "write", signal);
  if (!auth.ok) return apiErrorResponse(auth.error);
  const body = await readJsonBody(request, signal);
  if (!body.ok) return apiErrorResponse(body.error);
  const parsed = apiDealCreateInput.safeParse(body.value);
  if (!parsed.success) {
    return apiErrorResponse(
      new AppError(ERROR_IDS.DEAL_INPUT_INVALID, firstIssueMessage(parsed.error)),
    );
  }
  const guarded = await guardWrite("postDeals", auth.value.id, async () => {
    const customFields = parsed.data.customFields ?? {};
    const known = await validateDealCustomFieldsPartial(db, customFields, signal);
    if (!known.ok) return known;
    const session = await buildEntityCreateSession(db, auth.value, signal);
    const input = dealCreateInput.parse(parsed.data);
    const created = await createDealWithVisibilityFromParsed(db, session, input, signal);
    return created.ok ? ok(createdDealResponse(created.value)) : created;
  });
  return guarded.ok ? guarded.value : apiErrorResponse(guarded.error);
}

function fieldsChanged({ before, after }: PatchedDeal): boolean {
  const editable = (deal: DealRow): string =>
    JSON.stringify([
      deal.title,
      deal.value,
      deal.expectedCloseDate,
      deal.personId,
      deal.orgId,
      deal.lostReasonId,
      deal.lostReason,
      deal.customFields,
    ]);
  return editable(before) !== editable(after);
}

async function notifyPatched(db: Db, actorId: string, patched: PatchedDeal): Promise<void> {
  const { before, after: deal } = patched;
  if (deal.stageId !== before.stageId) {
    await notifyOnDealMove(db, { deal, actorId, signal: SIG() });
  }
  if (deal.status !== before.status) {
    await notifyOnDealUpdate(db, { deal, input: { status: deal.status }, actorId, signal: SIG() });
  } else if (fieldsChanged(patched)) {
    await notifyOnDealUpdate(db, { deal, input: {}, actorId, signal: SIG() });
  }
}

async function patchDealRequest(
  db: Db,
  request: Request,
  signal: AbortSignal,
  dealId: string,
): Promise<Response> {
  const auth = await authorizeApiRequest(db, request, "write", signal);
  if (!auth.ok) return apiErrorResponse(auth.error);
  const body = await readJsonBody(request, signal);
  if (!body.ok) return apiErrorResponse(body.error);
  const parsed = apiDealPatchInput.safeParse(body.value);
  if (!parsed.success) {
    return apiErrorResponse(
      new AppError(ERROR_IDS.DEAL_INPUT_INVALID, firstIssueMessage(parsed.error)),
    );
  }
  if (!isDealId(dealId)) return apiErrorResponse(dealNotFound(dealId));
  const guarded = await guardWrite("patchDeal", auth.value.id, async () => {
    const patched = await patchDealAtomically(db, auth.value, dealId, parsed.data, signal);
    if (!patched.ok) return patched;
    await notifyPatched(db, auth.value.id, patched.value);
    return ok(apiJsonResponse(toDealRecord(patched.value.after), 200));
  });
  return guarded.ok ? guarded.value : apiErrorResponse(guarded.error);
}

export async function getDeals(db: Db, request: Request, signal: AbortSignal): Promise<Response> {
  return withApiBoundary(
    "getDeals",
    "api",
    () => getDealsRequest(db, request, signal),
    request.signal,
  );
}

export async function getDeal(
  db: Db,
  request: Request,
  signal: AbortSignal,
  dealId: string,
): Promise<Response> {
  return withApiBoundary(
    "getDeal",
    "api",
    () => getDealRequest(db, request, signal, dealId),
    request.signal,
  );
}

export async function postDeals(db: Db, request: Request, signal: AbortSignal): Promise<Response> {
  return withApiBoundary(
    "postDeals",
    "api",
    () => postDealsRequest(db, request, signal),
    request.signal,
  );
}

export async function patchDeal(
  db: Db,
  request: Request,
  signal: AbortSignal,
  dealId: string,
): Promise<Response> {
  return withApiBoundary(
    "patchDeal",
    "api",
    () => patchDealRequest(db, request, signal, dealId),
    request.signal,
  );
}
