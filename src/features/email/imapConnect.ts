"use server";

import { env } from "@/config/env";
import { AGENTIC_ENQUEUE_TIMEOUT_MS, IMAP_ACTION_TIMEOUT_MS } from "@/constants/email";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import type { Db } from "@/db/client";
import { guardCsrf } from "@/features/identity/actions/shared";
import { requireBoss } from "@/jobs/requireBoss";
import { createContext } from "@/server/trpc/context";
import { type ActionResult, clientErr, toClientResult } from "@/types/actionResult";
import { connectImapMailbox, type ImapEnqueue, reconnectImapMailbox } from "./imapConnectCore";
import { imapConnectSchema, imapReconnectSchema } from "./imapConnectSchema";
import { enqueueInitialSync } from "./syncScheduling";
import { enqueueTeamBackfill } from "./teamBackfillJobs";

const enqueue: ImapEnqueue = {
  sync: enqueueInitialSync,
  backfill: async (accountId) => {
    const boss = requireBoss();
    if (boss !== null)
      await enqueueTeamBackfill(boss, accountId, AbortSignal.timeout(AGENTIC_ENQUEUE_TIMEOUT_MS));
  },
};

async function authorize(
  csrfToken: string | null,
): Promise<{ ok: true; actorId: string; db: Db } | ActionResult<never>> {
  const csrf = await guardCsrf(csrfToken);
  if (!csrf.ok) return clientErr(new AppError(ERROR_IDS.AUTH_CSRF, "csrf check failed", {}));
  const ctx = await createContext();
  return ctx.actor === null
    ? clientErr(new AppError(ERROR_IDS.AUTH_SESSION_DEAD, "unauthenticated", {}))
    : { ok: true, actorId: ctx.actor.id, db: ctx.db };
}

export async function connectImapMailboxAction(
  csrfToken: string | null,
  raw: unknown,
): Promise<ActionResult<{ accountId: string }>> {
  const signal = AbortSignal.timeout(IMAP_ACTION_TIMEOUT_MS);
  const auth = await authorize(csrfToken);
  if (!("actorId" in auth)) return auth;
  const input = imapConnectSchema.safeParse(raw);
  if (!input.success) {
    return clientErr(
      new AppError(ERROR_IDS.GMAIL_TEAM_MAILBOX_INPUT_INVALID, "invalid imap input", {}),
    );
  }
  return toClientResult(
    await connectImapMailbox(
      auth.db,
      {
        ...input.data,
        enabled: env.IMAP_ENABLED,
        allowedHosts: env.IMAP_ALLOWED_HOSTS,
        actorId: auth.actorId,
      },
      enqueue,
      signal,
    ),
  );
}

export async function reconnectImapMailboxAction(
  csrfToken: string | null,
  raw: unknown,
): Promise<ActionResult<{ accountId: string }>> {
  const signal = AbortSignal.timeout(IMAP_ACTION_TIMEOUT_MS);
  const auth = await authorize(csrfToken);
  if (!("actorId" in auth)) return auth;
  const input = imapReconnectSchema.safeParse(raw);
  if (!input.success) {
    return clientErr(
      new AppError(ERROR_IDS.GMAIL_TEAM_MAILBOX_INPUT_INVALID, "invalid imap input", {}),
    );
  }
  return toClientResult(
    await reconnectImapMailbox(
      auth.db,
      {
        ...input.data,
        enabled: env.IMAP_ENABLED,
        allowedHosts: env.IMAP_ALLOWED_HOSTS,
        actorId: auth.actorId,
      },
      enqueue,
      signal,
    ),
  );
}
