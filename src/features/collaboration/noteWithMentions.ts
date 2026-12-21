import type { AppError } from "@/constants/errorIds";
import { MENTION_SOURCES } from "@/constants/mentions";
import type { Db } from "@/db/client";
import type { Note } from "@/db/schema";
import { resolveAndStoreMentions } from "@/features/mentions/resolve";
import { resolveNewMentions } from "@/features/mentions/resolveNew";
import type { AuthUser } from "@/features/permissions/types";
import { err, ok, type Result } from "@/types/result";
import { createNote, updateNote } from "./notesRepo";
import type { NoteCreateInput } from "./notesSchemas";

const NOTE_SOURCE = MENTION_SOURCES[0];

export async function createNoteWithMentions(
  db: Db,
  actor: AuthUser,
  input: NoteCreateInput,
  signal: AbortSignal,
): Promise<Result<Note, AppError>> {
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

  return ok(row);
}

export async function updateNoteWithMentions(
  db: Db,
  actor: AuthUser,
  noteId: string,
  body: string,
  signal: AbortSignal,
  options: { pinned?: boolean } = {},
): Promise<Result<Note, AppError>> {
  const noteResult = await updateNote(db, actor, noteId, body, signal, options);
  if (!noteResult.ok) return err(noteResult.error);

  const mentionResult = await resolveNewMentions(db, {
    source: NOTE_SOURCE,
    sourceId: noteId,
    body,
    authorId: actor.id,
    entityType: noteResult.value.entityType,
    entityId: noteResult.value.entityId,
    signal,
  });

  if (!mentionResult.ok) {
    console.warn(
      `updateNoteWithMentions: mention resolution failed [${mentionResult.error.id}]: ${mentionResult.error.message}`,
    );
  }

  return ok(noteResult.value);
}
