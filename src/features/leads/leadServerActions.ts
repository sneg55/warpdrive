"use server";

import { eq } from "drizzle-orm";
import { ERROR_IDS } from "@/constants/errorIds";
import { db } from "@/db/client";
import { users } from "@/db/schema";
import { guardCsrf } from "@/features/identity/actions/shared";
import { SIG } from "@/features/identity/actions/sig";
import { guardWrite } from "@/server/guardWrite";
import { createContext } from "@/server/trpc/context";
import { type ClientError, clientErr } from "@/types/actionResult";
import { isLeadVisibleToSession } from "./createdVisibility";
import { archiveLead, createLead, type LeadSession } from "./leadActions";
import { bulkUpdateLeads } from "./leadBulk";
import { type BulkConvertSummary, bulkConvertLeads } from "./leadBulkConvert";
import { convertLead } from "./leadConvert";
import { updateLead } from "./leadUpdate";
import type {
  BulkConvertLeadsInput,
  BulkUpdateLeadsInput,
  ConvertLeadInput,
  LeadArchiveInput,
  LeadCreateInput,
  LeadUpdateInput,
} from "./schemas";

export type LeadActionResult<T = undefined> =
  | { ok: true; value: T }
  | { ok: false; error: ClientError };

async function authorize(
  csrfToken: string | null,
): Promise<{ ok: true; session: LeadSession } | { ok: false; error: ClientError }> {
  const csrfOk = await guardCsrf(csrfToken);
  if (!csrfOk.ok) return { ok: false, error: { id: ERROR_IDS.AUTH_CSRF } };
  const { actor } = await createContext();
  if (actor === null) return { ok: false, error: { id: ERROR_IDS.AUTH_SESSION_DEAD } };

  const flags: Record<string, boolean> = {};
  for (const f of actor.flags) flags[f] = true;
  const [urow] = await db
    .select({ primaryGroup: users.primaryVisibilityGroupId })
    .from(users)
    .where(eq(users.id, actor.id));

  return {
    ok: true,
    session: {
      userId: actor.id,
      isAdmin: actor.type === "admin",
      isActive: actor.isActive,
      sessionLive: true,
      visibilityGroupIds: Array.from(actor.groupIds),
      managedUserIds: Array.from(actor.managedUserIds ?? []),
      primaryVisibilityGroupId: urow?.primaryGroup ?? null,
      flags,
    },
  };
}

export async function createLeadAction(
  input: LeadCreateInput,
  csrfToken: string | null = null,
): Promise<LeadActionResult<{ id: string } | null>> {
  const auth = await authorize(csrfToken);
  if (!auth.ok) return auth;
  const r = await guardWrite("createLeadAction", auth.session.userId, () =>
    createLead(db, auth.session, input, SIG()),
  );
  if (!r.ok) return clientErr(r.error);
  if (!(await isLeadVisibleToSession(db, auth.session, r.value.id, SIG()))) {
    return { ok: true, value: null };
  }
  return { ok: true, value: { id: r.value.id } };
}

export async function archiveLeadAction(
  input: LeadArchiveInput,
  csrfToken: string | null = null,
): Promise<LeadActionResult> {
  const auth = await authorize(csrfToken);
  if (!auth.ok) return auth;
  const r = await archiveLead(db, auth.session, input, SIG());
  if (!r.ok) return clientErr(r.error);
  return { ok: true, value: undefined };
}

export async function convertLeadAction(
  input: ConvertLeadInput,
  csrfToken: string | null = null,
): Promise<LeadActionResult<{ dealId: string }>> {
  const auth = await authorize(csrfToken);
  if (!auth.ok) return auth;
  const r = await guardWrite("convertLeadAction", auth.session.userId, () =>
    convertLead(db, auth.session, input, SIG()),
  );
  if (!r.ok) return clientErr(r.error);
  return { ok: true, value: r.value };
}

export async function bulkUpdateLeadsAction(
  input: BulkUpdateLeadsInput,
  csrfToken: string | null = null,
): Promise<LeadActionResult<{ updated: number; skipped: number }>> {
  const auth = await authorize(csrfToken);
  if (!auth.ok) return auth;
  const r = await bulkUpdateLeads(db, auth.session, input, SIG());
  if (!r.ok) return clientErr(r.error);
  return { ok: true, value: r.value };
}

export async function updateLeadAction(
  input: LeadUpdateInput,
  csrfToken: string | null = null,
): Promise<LeadActionResult<{ id: string; updatedAt: string }>> {
  const auth = await authorize(csrfToken);
  if (!auth.ok) return auth;
  const r = await updateLead(db, auth.session, input, SIG());
  if (!r.ok) return clientErr(r.error);
  return { ok: true, value: r.value };
}

export async function bulkConvertLeadsAction(
  input: BulkConvertLeadsInput,
  csrfToken: string | null = null,
): Promise<LeadActionResult<BulkConvertSummary>> {
  const auth = await authorize(csrfToken);
  if (!auth.ok) return auth;
  const r = await bulkConvertLeads(db, auth.session, input, SIG());
  if (!r.ok) return clientErr(r.error);
  return { ok: true, value: r.value };
}
