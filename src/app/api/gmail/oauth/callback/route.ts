import { sql } from "drizzle-orm";
import { cookies } from "next/headers";
import { type NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { env } from "@/config/env";
import {
  EMAIL_CONNECT_PARAM,
  EMAIL_CONNECT_STATUS,
  type EmailConnectStatus,
} from "@/constants/emailConnect";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import {
  CALENDAR_CONNECT_STATE_PREFIX,
  GOOGLE_REQUEUE_TIMEOUT_MS,
  SCHEDULING_PAGE_PATH,
} from "@/constants/scheduling";
import { TEAM_MAILBOX_INTENT_PREFIX } from "@/constants/teamMailbox";
import type { Db } from "@/db/client";
import { googleCallbacks } from "@/extensions/server/googleCallbacks";
import { gmailOAuthDeps } from "@/features/email/gmailOAuthHttp";
import { exchangeAndBind, GMAIL_OAUTH_STATE_COOKIE, stateMatches } from "@/features/email/oauth";
import { enqueueInitialSync } from "@/features/email/syncScheduling";
import { exchangeTeamMailbox } from "@/features/email/teamMailboxConnect";
import {
  consumeTeamMailboxIntent,
  type TeamMailboxIntent,
} from "@/features/email/teamMailboxIntent";
import { readCalendarConnection } from "@/features/scheduling/google/connect";
import { requeueUnsent } from "@/features/scheduling/google/job";
import { createContext } from "@/server/trpc/context";
import { err, ok, type Result } from "@/types/result";

const querySchema = z.object({ code: z.string().min(1), state: z.string().min(1) });

const INBOX_PATH = "/inbox";

type Landing = typeof INBOX_PATH | typeof SCHEDULING_PAGE_PATH;

function landingFor(state: string): Landing {
  return state.startsWith(CALENDAR_CONNECT_STATE_PREFIX) ? SCHEDULING_PAGE_PATH : INBOX_PATH;
}

function redirect(landing: Landing, status: EmailConnectStatus): NextResponse {
  return NextResponse.redirect(
    new URL(`${landing}?${EMAIL_CONNECT_PARAM}=${status}`, env.BASE_URL),
  );
}

function teamRedirect(accountId: string, status: EmailConnectStatus | null): NextResponse {
  const url = new URL("/settings/team-mailboxes", env.BASE_URL);
  url.searchParams.set("mailbox", accountId);
  if (status !== null) url.searchParams.set(EMAIL_CONNECT_PARAM, status);
  return NextResponse.redirect(url);
}

export async function GET(req: NextRequest): Promise<NextResponse> {
  const signal = AbortSignal.timeout(10_000);
  const ctx = await createContext();
  if (ctx.session === null) {
    return NextResponse.redirect(new URL("/login", env.BASE_URL));
  }

  const state = req.nextUrl.searchParams.get("state") ?? "";
  const started = googleCallbacks.find(({ statePrefix }) => state.startsWith(statePrefix));
  if (started !== undefined)
    return started.handle(req, { db: ctx.db, session: ctx.session }, signal);

  const parsed = querySchema.safeParse(Object.fromEntries(req.nextUrl.searchParams));
  if (!parsed.success) return redirect(landingFor(state), EMAIL_CONNECT_STATUS.error);
  const landing = landingFor(parsed.data.state);
  const calendarTrip = landing === SCHEDULING_PAGE_PATH;

  const jar = await cookies();
  const stateCookie = jar.get(GMAIL_OAUTH_STATE_COOKIE)?.value;
  jar.delete(GMAIL_OAUTH_STATE_COOKIE);
  if (!stateMatches(parsed.data.state, stateCookie))
    return redirect(landing, EMAIL_CONNECT_STATUS.error);

  try {
    const userRes = await ctx.db.execute(
      sql`SELECT email FROM users WHERE id = ${ctx.session.userId}`,
    );
    signal.throwIfAborted();
    const userRow = userRes.rows[0] as { email: string } | undefined;
    if (userRow === undefined) return redirect(landing, EMAIL_CONNECT_STATUS.error);

    const intent = await consumeTeamMailboxIntent(
      ctx.db,
      parsed.data.state,
      ctx.session.sessionId,
      signal,
    );
    if (parsed.data.state.startsWith(TEAM_MAILBOX_INTENT_PREFIX) && intent === null)
      return redirect(landing, EMAIL_CONNECT_STATUS.error);
    const bindArgs = {
      signal,
      db: ctx.db,
      code: parsed.data.code,
      sessionUserId: ctx.session.userId,
      sessionEmail: userRow.email,
      deps: gmailOAuthDeps,
    };
    const r =
      intent === null
        ? await exchangeAndBind({ ...bindArgs, requireGmailScopes: calendarTrip })
        : await exchangeTeamMailbox({
            ...bindArgs,
            actorId: ctx.session.userId,
            backfillDays: intent.backfillDays,
            reconnectAccountId: intent.reconnectAccountId,
          });
    const owner = { db: ctx.db, userId: ctx.session.userId };
    return await finishConnect({ landing, intent, owner }, r, signal);
  } catch (e) {
    if (!calendarTrip) signal.throwIfAborted();
    console.error(
      "[gmail/oauth/callback] connect failed:",
      e instanceof Error ? e.name : "unknown",
    );
    return redirect(landing, EMAIL_CONNECT_STATUS.error);
  }
}

async function resendUnsentInvites(db: Db, userId: string): Promise<void> {
  const signal = AbortSignal.timeout(GOOGLE_REQUEUE_TIMEOUT_MS);
  try {
    const connection = await readCalendarConnection(db, userId, signal);
    if (connection.state === "ready") await requeueUnsent(db, userId, signal);
  } catch (e) {
    console.error(
      "[gmail/oauth/callback] unsent invites were not queued:",
      e instanceof Error ? e.name : "unknown",
    );
  }
}

async function finishConnect(
  trip: {
    landing: Landing;
    intent: TeamMailboxIntent | null;
    owner: { db: Db; userId: string };
  },
  r: Result<{ accountId: string }, AppError>,
  signal: AbortSignal,
): Promise<NextResponse> {
  const { landing, intent } = trip;
  if (!r.ok && intent !== null && intent.reconnectAccountId !== null)
    return teamRedirect(intent.reconnectAccountId, reconnectFailureStatus(r.error));
  if (!r.ok) return redirect(landing, EMAIL_CONNECT_STATUS.error);
  const answersAfterDeadline = landing === SCHEDULING_PAGE_PATH;
  const queued = await startSync({ accountId: r.value.accountId, answersAfterDeadline }, signal);
  if (intent !== null)
    return teamRedirect(r.value.accountId, queued.ok ? null : EMAIL_CONNECT_STATUS.syncNotQueued);
  await resendUnsentInvites(trip.owner.db, trip.owner.userId);
  return redirect(
    landing,
    queued.ok ? EMAIL_CONNECT_STATUS.ok : EMAIL_CONNECT_STATUS.syncNotQueued,
  );
}

function reconnectFailureStatus(error: AppError): EmailConnectStatus {
  return error.id === ERROR_IDS.GMAIL_TEAM_MAILBOX_RECONNECT_MISMATCH
    ? EMAIL_CONNECT_STATUS.accountMismatch
    : EMAIL_CONNECT_STATUS.error;
}

async function startSync(
  args: { accountId: string; answersAfterDeadline: boolean },
  signal: AbortSignal,
): Promise<Result<void, AppError>> {
  const { accountId } = args;
  try {
    await enqueueInitialSync(accountId);
    signal.throwIfAborted();
    return ok(undefined);
  } catch (e) {
    if (!args.answersAfterDeadline) signal.throwIfAborted();
    console.error(
      "[gmail/oauth/callback] initial sync enqueue failed:",
      e instanceof Error ? e.name : "unknown",
    );
    return err(
      new AppError(ERROR_IDS.GMAIL_INITIAL_SYNC_NOT_QUEUED, "initial sync was not queued", {
        accountId,
      }),
    );
  }
}
