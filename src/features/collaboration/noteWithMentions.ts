import { and, eq } from "drizzle-orm";
import type { AppError } from "@/constants/errorIds";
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
): Promise<string[]> {
  signal.throwIfAborted();
  const rows = await db
    .selectDistinct({ mentionedUserId: mentions.mentionedUserId })
    .from(mentions)
    .where(and(eq(mentions.source, NOTE_SOURCE), eq(mentions.sourceId, noteId)));
  return rows.map((row) => row.mentionedUserId);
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

  const excludedUserIds = await existingMentionedUserIds(db, noteId, signal);

  const mentionResult = await resolveAndStoreMentions(db, {
    source: NOTE_SOURCE,
    sourceId: noteId,
    body,
    authorId: actor.id,
    entityType: noteResult.value.entityType,
    entityId: noteResult.value.entityId,
    excludeUserIds: excludedUserIds,
    signal,
  });

  if (!mentionResult.ok) {
    console.warn(
      `updateNoteWithMentions: mention resolution failed [${mentionResult.error.id}]: ${mentionResult.error.message}`,
    );
  }

  return ok({ id: noteResult.value.id });
}
