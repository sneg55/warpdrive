import { z } from "zod";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import type { Db } from "@/db/client";
import { createPerson, findPersonsByEmail } from "@/features/contacts/personsRepo";
import { MAX_EMAIL_LEN, personCreateInput } from "@/features/contacts/schemas";
import { buildContactActor } from "@/server/actorContext";
import { guardWrite } from "@/server/guardWrite";
import { ok } from "@/types/result";
import { authenticateApiToken } from "./auth";
import { withApiBoundary } from "./boundary";
import { apiErrorResponse, apiJsonResponse, scopeDenied } from "./http";
import { firstIssueMessage, headersOf, readJsonBody } from "./request";

const emailQueryInput = z.object({
  email: z.string().trim().min(1).max(MAX_EMAIL_LEN).email(),
});

async function getPersonsRequest(db: Db, request: Request, signal: AbortSignal): Promise<Response> {
  const auth = await authenticateApiToken(db, headersOf(request), signal);
  if (!auth.ok) return apiErrorResponse(auth.error);
  const denied = scopeDenied(auth.value.scopes, "read");
  if (denied !== null) return apiErrorResponse(denied);

  const url = new URL(request.url);
  const email = url.searchParams.get("email");
  if (email === null) {
    return apiErrorResponse(
      new AppError(ERROR_IDS.API_QUERY_INVALID, "the email query parameter is required"),
    );
  }
  const parsed = emailQueryInput.safeParse({ email });
  if (!parsed.success) {
    return apiErrorResponse(
      new AppError(ERROR_IDS.API_QUERY_INVALID, firstIssueMessage(parsed.error)),
    );
  }

  const contactActor = await buildContactActor(db, auth.value.actor, signal);
  const rows = await findPersonsByEmail(db, contactActor, parsed.data.email, signal);
  return apiJsonResponse(rows, 200);
}

async function postPersonsRequest(
  db: Db,
  request: Request,
  signal: AbortSignal,
): Promise<Response> {
  const auth = await authenticateApiToken(db, headersOf(request), signal);
  if (!auth.ok) return apiErrorResponse(auth.error);
  const denied = scopeDenied(auth.value.scopes, "write");
  if (denied !== null) return apiErrorResponse(denied);
  const body = await readJsonBody(request, signal);
  if (!body.ok) return apiErrorResponse(body.error);
  const parsed = personCreateInput.safeParse(body.value);
  if (!parsed.success) {
    return apiErrorResponse(
      new AppError(ERROR_IDS.CONTACT_CREATE_INPUT_INVALID, firstIssueMessage(parsed.error)),
    );
  }
  const guarded = await guardWrite("postPersons", auth.value.actor.id, async () => {
    const contactActor = await buildContactActor(db, auth.value.actor, signal);
    const created = await createPerson(db, contactActor, parsed.data, signal);
    if (!created.ok) return created;
    return ok(apiJsonResponse(created.value, 201));
  });
  return guarded.ok ? guarded.value : apiErrorResponse(guarded.error);
}

export async function getPersons(db: Db, request: Request, signal: AbortSignal): Promise<Response> {
  return withApiBoundary(
    "getPersons",
    "api",
    () => getPersonsRequest(db, request, signal),
    request.signal,
  );
}

export async function postPersons(
  db: Db,
  request: Request,
  signal: AbortSignal,
): Promise<Response> {
  return withApiBoundary(
    "postPersons",
    "api",
    () => postPersonsRequest(db, request, signal),
    request.signal,
  );
}
