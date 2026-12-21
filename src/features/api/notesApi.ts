import { z } from "zod";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import type { Db } from "@/db/client";
import { getNoteForViewer, listNotesPage } from "@/features/collaboration/notesRepo";
import {
  createNoteWithMentions,
  updateNoteWithMentions,
} from "@/features/collaboration/noteWithMentions";
import { gateParent } from "@/features/collaboration/parentGate";
import { toAuthUser } from "@/server/actorContext";
import { guardWrite } from "@/server/guardWrite";
import { err, ok, type Result } from "@/types/result";
import { authenticateApiToken } from "./auth";
import { withApiBoundary } from "./boundary";
import { type ApiScope, apiErrorResponse, apiJsonResponse, scopeDenied } from "./http";
import { apiNoteCreateInput, apiNoteUpdateInput, parseNoteListQuery } from "./notesSchemas";
import { firstIssueMessage, headersOf, readJsonBody } from "./request";

type ApiActor = Result<{ userId: string; actor: ReturnType<typeof toAuthUser> }, AppError>;

function isNoteId(value: string): boolean {
  return z.string().uuid().safeParse(value).success;
}

function noteNotFound(noteId: string): AppError {
  return new AppError(ERROR_IDS.NOTE_NOT_FOUND, "note not found", { noteId });
}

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
  return ok({ userId: auth.value.actor.id, actor: toAuthUser(auth.value.actor) });
}

async function getNotesRequest(db: Db, request: Request, signal: AbortSignal): Promise<Response> {
  const auth = await authenticate(db, request, signal, "read");
  if (!auth.ok) return apiErrorResponse(auth.error);

  const parsed = parseNoteListQuery(new URL(request.url).searchParams);
  if (!parsed.ok) return apiErrorResponse(parsed.error);

  const gate = await gateParent(
    db,
    auth.value.actor,
    parsed.value.entityType,
    parsed.value.entityId,
    signal,
  );
  if (!gate.ok) return apiErrorResponse(gate.error);

  const rows = await listNotesPage(
    db,
    parsed.value.entityType,
    parsed.value.entityId,
    parsed.value.start,
    parsed.value.limit,
    signal,
  );
  return apiJsonResponse(rows, 200);
}

async function postNotesRequest(db: Db, request: Request, signal: AbortSignal): Promise<Response> {
  const auth = await authenticate(db, request, signal, "write");
  if (!auth.ok) return apiErrorResponse(auth.error);
  const body = await readJsonBody(request, signal);
  if (!body.ok) return apiErrorResponse(body.error);
  const parsed = apiNoteCreateInput.safeParse(body.value);
  if (!parsed.success) {
    return apiErrorResponse(
      new AppError(ERROR_IDS.NOTE_INPUT_INVALID, firstIssueMessage(parsed.error)),
    );
  }
  const guarded = await guardWrite("postNotes", auth.value.userId, async () => {
    const created = await createNoteWithMentions(db, auth.value.actor, parsed.data, signal);
    if (!created.ok) return created;
    return ok(apiJsonResponse(created.value, 201));
  });
  return guarded.ok ? guarded.value : apiErrorResponse(guarded.error);
}

async function getNoteRequest(
  db: Db,
  request: Request,
  signal: AbortSignal,
  noteId: string,
): Promise<Response> {
  const auth = await authenticate(db, request, signal, "read");
  if (!auth.ok) return apiErrorResponse(auth.error);
  if (!isNoteId(noteId)) return apiErrorResponse(noteNotFound(noteId));
  const found = await getNoteForViewer(db, auth.value.actor, noteId, signal);
  if (!found.ok) return apiErrorResponse(found.error);
  return apiJsonResponse(found.value, 200);
}

async function putNoteRequest(
  db: Db,
  request: Request,
  signal: AbortSignal,
  noteId: string,
): Promise<Response> {
  const auth = await authenticate(db, request, signal, "write");
  if (!auth.ok) return apiErrorResponse(auth.error);
  const body = await readJsonBody(request, signal);
  if (!body.ok) return apiErrorResponse(body.error);
  const parsed = apiNoteUpdateInput.safeParse(body.value);
  if (!parsed.success) {
    return apiErrorResponse(
      new AppError(ERROR_IDS.NOTE_INPUT_INVALID, firstIssueMessage(parsed.error)),
    );
  }
  if (!isNoteId(noteId)) return apiErrorResponse(noteNotFound(noteId));
  const guarded = await guardWrite("putNotes", auth.value.userId, async () => {
    const found = await getNoteForViewer(db, auth.value.actor, noteId, signal);
    if (!found.ok) return found;
    const updated = await updateNoteWithMentions(
      db,
      auth.value.actor,
      noteId,
      parsed.data.body,
      signal,
      { pinned: parsed.data.pinned },
    );
    if (!updated.ok) return updated;
    return ok(apiJsonResponse(updated.value, 200));
  });
  return guarded.ok ? guarded.value : apiErrorResponse(guarded.error);
}

export async function getNotes(db: Db, request: Request, signal: AbortSignal): Promise<Response> {
  return withApiBoundary(
    "getNotes",
    "api",
    () => getNotesRequest(db, request, signal),
    request.signal,
  );
}

export async function postNotes(db: Db, request: Request, signal: AbortSignal): Promise<Response> {
  return withApiBoundary(
    "postNotes",
    "api",
    () => postNotesRequest(db, request, signal),
    request.signal,
  );
}

export async function getNote(
  db: Db,
  request: Request,
  signal: AbortSignal,
  noteId: string,
): Promise<Response> {
  return withApiBoundary(
    "getNote",
    "api",
    () => getNoteRequest(db, request, signal, noteId),
    request.signal,
  );
}

export async function putNote(
  db: Db,
  request: Request,
  signal: AbortSignal,
  noteId: string,
): Promise<Response> {
  return withApiBoundary(
    "putNote",
    "api",
    () => putNoteRequest(db, request, signal, noteId),
    request.signal,
  );
}
