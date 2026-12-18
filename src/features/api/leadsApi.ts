import { AppError, ERROR_IDS } from "@/constants/errorIds";
import type { Db } from "@/db/client";
import { isLeadVisibleToSession } from "@/features/leads/createdVisibility";
import { createLead } from "@/features/leads/leadActions";
import { leadCreateInput } from "@/features/leads/schemas";
import { buildEntityCreateSession } from "@/server/actorContext";
import { authenticateApiToken } from "./auth";
import { apiErrorResponse, apiJsonResponse, scopeDenied } from "./http";
import { firstIssueMessage, headersOf, readJsonBody } from "./request";

const API_SOURCE_ORIGIN = "api";

function withApiSourceOrigin(raw: unknown): unknown {
  if (typeof raw === "object" && raw !== null && !Array.isArray(raw)) {
    return { sourceOrigin: API_SOURCE_ORIGIN, ...raw };
  }
  return raw;
}

export async function postLeads(db: Db, request: Request, signal: AbortSignal): Promise<Response> {
  const auth = await authenticateApiToken(db, headersOf(request), signal);
  if (!auth.ok) return apiErrorResponse(auth.error);
  const denied = scopeDenied(auth.value.scopes, "write");
  if (denied !== null) return apiErrorResponse(denied);
  const body = await readJsonBody(request, signal);
  if (!body.ok) return apiErrorResponse(body.error);
  const parsed = leadCreateInput.safeParse(withApiSourceOrigin(body.value));
  if (!parsed.success) {
    return apiErrorResponse(
      new AppError(ERROR_IDS.LEAD_CREATE_INPUT_INVALID, firstIssueMessage(parsed.error)),
    );
  }
  const session = await buildEntityCreateSession(db, auth.value.actor, signal);
  const created = await createLead(db, session, parsed.data, signal);
  if (!created.ok) return apiErrorResponse(created.error);
  const visible = await isLeadVisibleToSession(db, session, created.value.id, signal);
  if (visible !== true) return apiJsonResponse({ created: true }, 201);
  return apiJsonResponse(created.value, 201);
}
