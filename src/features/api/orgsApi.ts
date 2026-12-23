import { z } from "zod";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import type { Db } from "@/db/client";
import { createOrg, findOrgsByName, updateOrg } from "@/features/contacts/orgsRepo";
import { orgCreateInput, orgUpdateInput } from "@/features/contacts/schemas";
import { can } from "@/features/permissions/can";
import { permDenied } from "@/features/permissions/denial";
import { buildContactActor } from "@/server/actorContext";
import { guardWrite } from "@/server/guardWrite";
import type { HydratedActor } from "@/server/hydrateActor";
import { err, ok, type Result } from "@/types/result";
import { authenticateApiToken } from "./auth";
import { withApiBoundary } from "./boundary";
import { type ApiScope, apiErrorResponse, apiJsonResponse, scopeDenied } from "./http";
import { firstIssueMessage, headersOf, readJsonBody } from "./request";

const orgListQuery = z.strictObject({
  name: z.string().trim().min(1).max(255),
  start: z.coerce.number().int().min(0).optional(),
  limit: z.coerce.number().int().min(1).max(500).optional(),
});

interface OrgListPage {
  name: string;
  start: number;
  limit: number;
}

function parseOrgListQuery(params: URLSearchParams): Result<OrgListPage, AppError> {
  const raw: Record<string, string> = {};
  for (const [key, value] of params.entries()) raw[key] = value;
  const parsed = orgListQuery.safeParse(raw);
  if (!parsed.success) {
    return err(new AppError(ERROR_IDS.API_QUERY_INVALID, firstIssueMessage(parsed.error)));
  }
  return ok({
    name: parsed.data.name,
    start: parsed.data.start ?? 0,
    limit: parsed.data.limit ?? 100,
  });
}

type ApiActor = Result<{ userId: string; actor: HydratedActor }, AppError>;

async function authenticate(
  db: Db,
  request: Request,
  signal: AbortSignal,
  scope: ApiScope,
): Promise<ApiActor> {
  const auth = await authenticateApiToken(db, headersOf(request), signal);
  if (!auth.ok) return err(auth.error);
  const denied = scopeDenied(auth.value.scopes, scope);
  if (denied !== null) return err(denied);
  return ok({ userId: auth.value.actor.id, actor: auth.value.actor });
}

function orgNotFound(orgId: string): AppError {
  return new AppError(ERROR_IDS.CONTACT_NOT_FOUND, "not found", { id: orgId });
}

function isOrgId(value: string): boolean {
  return z.string().uuid().safeParse(value).success;
}

const orgPatchBody = orgUpdateInput.omit({ id: true });

async function getOrganizationsRequest(
  db: Db,
  request: Request,
  signal: AbortSignal,
): Promise<Response> {
  const auth = await authenticate(db, request, signal, "read");
  if (!auth.ok) return apiErrorResponse(auth.error);

  const parsed = parseOrgListQuery(new URL(request.url).searchParams);
  if (!parsed.ok) return apiErrorResponse(parsed.error);

  const contactActor = await buildContactActor(db, auth.value.actor, signal);
  const rows = await findOrgsByName(
    db,
    contactActor,
    parsed.value.name,
    { start: parsed.value.start, limit: parsed.value.limit },
    signal,
  );
  return apiJsonResponse(rows, 200);
}

async function postOrganizationsRequest(
  db: Db,
  request: Request,
  signal: AbortSignal,
): Promise<Response> {
  const auth = await authenticate(db, request, signal, "write");
  if (!auth.ok) return apiErrorResponse(auth.error);
  const body = await readJsonBody(request, signal);
  if (!body.ok) return apiErrorResponse(body.error);
  const parsed = orgCreateInput.safeParse(body.value);
  if (!parsed.success) {
    return apiErrorResponse(
      new AppError(ERROR_IDS.CONTACT_CREATE_INPUT_INVALID, firstIssueMessage(parsed.error)),
    );
  }
  const guarded = await guardWrite("postOrganizations", auth.value.userId, async () => {
    const contactActor = await buildContactActor(db, auth.value.actor, signal);
    if (can(contactActor, "contact.create") === false) {
      return err(permDenied(contactActor, "contact.create"));
    }
    const created = await createOrg(db, contactActor, parsed.data, signal);
    if (!created.ok) return created;
    return ok(apiJsonResponse(created.value, 201));
  });
  return guarded.ok ? guarded.value : apiErrorResponse(guarded.error);
}

async function patchOrganizationsRequest(
  db: Db,
  request: Request,
  signal: AbortSignal,
  orgId: string,
): Promise<Response> {
  const auth = await authenticate(db, request, signal, "write");
  if (!auth.ok) return apiErrorResponse(auth.error);
  if (!isOrgId(orgId)) return apiErrorResponse(orgNotFound(orgId));
  const body = await readJsonBody(request, signal);
  if (!body.ok) return apiErrorResponse(body.error);
  const parsed = orgPatchBody.safeParse(body.value);
  if (!parsed.success) {
    return apiErrorResponse(
      new AppError(ERROR_IDS.CONTACT_UPDATE_INPUT_INVALID, firstIssueMessage(parsed.error)),
    );
  }
  const guarded = await guardWrite("patchOrganizations", auth.value.userId, async () => {
    const contactActor = await buildContactActor(db, auth.value.actor, signal);
    const updated = await updateOrg(db, contactActor, { ...parsed.data, id: orgId }, signal, {
      customFields: "merge",
    });
    if (!updated.ok) return updated;
    return ok(apiJsonResponse(updated.value, 200));
  });
  return guarded.ok ? guarded.value : apiErrorResponse(guarded.error);
}

export async function getOrganizations(
  db: Db,
  request: Request,
  signal: AbortSignal,
): Promise<Response> {
  return withApiBoundary(
    "getOrganizations",
    "api",
    () => getOrganizationsRequest(db, request, signal),
    request.signal,
  );
}

export async function postOrganizations(
  db: Db,
  request: Request,
  signal: AbortSignal,
): Promise<Response> {
  return withApiBoundary(
    "postOrganizations",
    "api",
    () => postOrganizationsRequest(db, request, signal),
    request.signal,
  );
}

export async function patchOrganization(
  db: Db,
  request: Request,
  signal: AbortSignal,
  orgId: string,
): Promise<Response> {
  return withApiBoundary(
    "patchOrganization",
    "api",
    () => patchOrganizationsRequest(db, request, signal, orgId),
    request.signal,
  );
}
