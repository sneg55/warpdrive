import { and, eq } from "drizzle-orm";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import { MENTION_SOURCES } from "@/constants/mentions";
import type { Db } from "@/db/client";
import { mentions } from "@/db/schema";
import { resolveAndStoreMentions } from "@/features/mentions/resolve";
import type { AuthUser } from "@/features/permissions/types";
import { err, ok, type Result } from "@/types/result";
import { createNote, updateNote } from "./notesRepo";
import type { NoteCreateInput } from "./notesSchemas";

const NOTE_SOURCE = MENTION_SOURCES[0];

async function existingMentionedUserIds(
  db: Db,
  noteId: string,
  signal: AbortSignal,
): Promise<Result<string[], AppError>> {
  try {
    signal.throwIfAborted();
    const rows = await db
      .selectDistinct({ mentionedUserId: mentions.mentionedUserId })
      .from(mentions)
      .where(and(eq(mentions.source, NOTE_SOURCE), eq(mentions.sourceId, noteId)));
    return ok(rows.map((row) => row.mentionedUserId));
  } catch (e) {
    if (e instanceof Error && e.name === "AbortError") throw e;
    const msg = e instanceof Error ? e.message : String(e);
    return err(
      new AppError(ERROR_IDS.NOTIF_PRODUCE_FAILED, `existingMentionedUserIds failed: ${msg}`),
    );
  }
}

export async function createNoteWithMentions(
  db: Db,
  actor: AuthUser,
  input: NoteCreateInput,
  signal: AbortSignal,
): Promise<Result<{ id: string }, AppError>> {
  const noteResult = await createNote(db, actor, input, signal);
  if (!noteResult.ok) return err(noteResult.error);

  const row = noteResult.value;

  const mentionResult = await resolveAndStoreMentions(db, {
    source: NOTE_SOURCE,
    sourceId: row.id,
    body: input.body,
    authorId: actor.id,
    entityType: input.entityType,
    entityId: input.entityId,
    signal,
  });

  if (!mentionResult.ok) {
    console.warn(
      `createNoteWithMentions: mention resolution failed [${mentionResult.error.id}]: ${mentionResult.error.message}`,
    );
  }

  return ok({ id: row.id });
}

export async function updateNoteWithMentions(
  db: Db,
  actor: AuthUser,
  noteId: string,
  body: string,
  signal: AbortSignal,
): Promise<Result<{ id: string }, AppError>> {
  const noteResult = await updateNote(db, actor, noteId, body, signal);
  if (!noteResult.ok) return err(noteResult.error);

  const existing = await existingMentionedUserIds(db, noteId, signal);
  if (!existing.ok) {
    console.warn(
      `updateNoteWithMentions: mention lookup failed [${existing.error.id}]: ${existing.error.message}`,
    );
    return ok({ id: noteResult.value.id });
  }

  const mentionResult = await resolveAndStoreMentions(db, {
    source: NOTE_SOURCE,
    sourceId: noteId,
    body,
    authorId: actor.id,
    entityType: noteResult.value.entityType,
    entityId: noteResult.value.entityId,
    excludeUserIds: existing.value,
    signal,
  });

  if (!mentionResult.ok) {
    console.warn(
      `updateNoteWithMentions: mention resolution failed [${mentionResult.error.id}]: ${mentionResult.error.message}`,
    );
  }

  return ok({ id: noteResult.value.id });
}
