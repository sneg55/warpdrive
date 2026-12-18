"use server";

import { ERROR_IDS } from "@/constants/errorIds";
import { db } from "@/db/client";
import { guardCsrf } from "@/features/identity/actions/shared";
import { SIG } from "@/features/identity/actions/sig";
import { createContext } from "@/server/trpc/context";
import { type ClientError, clientErr } from "@/types/actionResult";
import {
  createPipelineWithStages,
  createStage,
  renamePipeline,
  reorderStages,
} from "./pipelineActions";
import type {
  PipelineCreateInput,
  PipelineRenameInput,
  StageCreateInput,
  StageDeleteInput,
  StageReorderInput,
  StageUpdateInput,
} from "./schemas";
import { deleteStage, updateStage } from "./stageActions";

export type EditResult<T = undefined> = { ok: true; value: T } | { ok: false; error: ClientError };

interface ManageSession {
  userId: string;
  isAdmin: boolean;
  flags: Record<string, boolean>;
}

async function authorize(
  csrfToken: string | null,
): Promise<{ ok: true; session: ManageSession } | { ok: false; error: ClientError }> {
  const csrfOk = await guardCsrf(csrfToken);
  if (!csrfOk.ok) return { ok: false, error: { id: ERROR_IDS.AUTH_CSRF } };
  const { actor } = await createContext();
  if (actor === null) return { ok: false, error: { id: ERROR_IDS.AUTH_SESSION_DEAD } };
  const flags: Record<string, boolean> = {};
  for (const f of actor.flags) flags[f] = true;
  return {
    ok: true,
    session: { userId: actor.id, isAdmin: actor.type === "admin", flags },
  };
}

export async function createPipelineAction(
  input: PipelineCreateInput,
  csrfToken: string | null = null,
): Promise<EditResult<{ id: string; name: string }>> {
  const auth = await authorize(csrfToken);
  if (!auth.ok) return auth;
  const r = await createPipelineWithStages(db, auth.session, input, SIG());
  if (!r.ok) return clientErr(r.error);
  return { ok: true, value: { id: r.value.id, name: r.value.name } };
}

export async function renamePipelineAction(
  input: PipelineRenameInput,
  csrfToken: string | null = null,
): Promise<EditResult<{ id: string; name: string }>> {
  const auth = await authorize(csrfToken);
  if (!auth.ok) return auth;
  const r = await renamePipeline(db, auth.session, input, SIG());
  if (!r.ok) return clientErr(r.error);
  return { ok: true, value: { id: r.value.id, name: r.value.name } };
}

export async function createStageAction(
  input: StageCreateInput,
  csrfToken: string | null = null,
): Promise<EditResult<{ id: string }>> {
  const auth = await authorize(csrfToken);
  if (!auth.ok) return auth;
  const r = await createStage(db, auth.session, input, SIG());
  if (!r.ok) return clientErr(r.error);
  return { ok: true, value: { id: r.value.id } };
}

export async function updateStageAction(
  input: StageUpdateInput,
  csrfToken: string | null = null,
): Promise<EditResult<{ id: string }>> {
  const auth = await authorize(csrfToken);
  if (!auth.ok) return auth;
  const r = await updateStage(db, auth.session, input, SIG());
  if (!r.ok) return clientErr(r.error);
  return { ok: true, value: { id: r.value.id } };
}

export async function deleteStageAction(
  input: StageDeleteInput,
  csrfToken: string | null = null,
): Promise<EditResult> {
  const auth = await authorize(csrfToken);
  if (!auth.ok) return auth;
  const r = await deleteStage(db, auth.session, input, SIG());
  if (!r.ok) return clientErr(r.error);
  return { ok: true, value: undefined };
}

export async function reorderStagesAction(
  input: StageReorderInput,
  csrfToken: string | null = null,
): Promise<EditResult> {
  const auth = await authorize(csrfToken);
  if (!auth.ok) return auth;
  const r = await reorderStages(db, auth.session, input, SIG());
  if (!r.ok) return clientErr(r.error);
  return { ok: true, value: undefined };
}
