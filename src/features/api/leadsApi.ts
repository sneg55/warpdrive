import { AppError, ERROR_IDS } from "@/constants/errorIds";
import type { Db } from "@/db/client";
import { createLeadWithVisibilityFromParsed } from "@/features/leads/createdVisibility";
import { leadCreateInput } from "@/features/leads/schemas";
import { buildEntityCreateSession } from "@/server/actorContext";
import { guardWrite } from "@/server/guardWrite";
import { ok } from "@/types/result";
import { authenticateApiToken } from "./auth";
import { withApiBoundary } from "./boundary";
import { apiErrorResponse, apiJsonResponse, scopeDenied } from "./http";
import { firstIssueMessage, headersOf, readJsonBody } from "./request";

const API_SOURCE_ORIGIN = "api";

function withApiSourceOrigin(raw: unknown): unknown {
  if (typeof raw === "object" && raw !== null && !Array.isArray(raw)) {
    return { sourceOrigin: API_SOURCE_ORIGIN, ...raw };
  }
  return raw;
}

async function postLeadsRequest(db: Db, request: Request, signal: AbortSignal): Promise<Response> {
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
  const guarded = await guardWrite("postLeads", auth.value.actor.id, async () => {
    const session = await buildEntityCreateSession(db, auth.value.actor, signal);
    const created = await createLeadWithVisibilityFromParsed(db, session, parsed.data, signal);
    if (!created.ok) return created;
    if (created.value.visible !== true) return ok(apiJsonResponse({ created: true }, 201));
    return ok(apiJsonResponse(created.value.lead, 201));
  });
  return guarded.ok ? guarded.value : apiErrorResponse(guarded.error);
}

export async function postLeads(db: Db, request: Request, signal: AbortSignal): Promise<Response> {
  return withApiBoundary(
    "postLeads",
    "api",
    () => postLeadsRequest(db, request, signal),
    request.signal,
  );
}
