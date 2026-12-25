"use server";

import type { z } from "zod";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import { CALENDAR_CONNECT_STATE_PREFIX } from "@/constants/scheduling";
import type { Db } from "@/db/client";
import { consentUnavailable, startPersonalConsent } from "@/features/email/personalConsent";
import { guardCsrf } from "@/features/identity/actions/shared";
import { SIG } from "@/features/identity/actions/sig";
import type { PermSetUser } from "@/features/permissions/effective";
import { guardWrite } from "@/server/guardWrite";
import { createContext } from "@/server/trpc/context";
import { type ActionResult, clientErr, toClientResult } from "@/types/actionResult";
import { err, ok, type Result } from "@/types/result";
import { isSchedulerOn, schedulerSwitchedOff } from "./companySwitch";
import { readCalendarConnection } from "./google/connect";
import { type RequeueOutcome, requeueUnsent } from "./google/job";
import type { SavedLink } from "./linkSummary";
import { createLink, deleteLink, updateLink } from "./linksRepo";
import { resendInvite } from "./resendInvite";
import {
  bookedActivityInput,
  type LinkInput,
  linkIdInput,
  selectedActivitiesInput,
  shareInput,
} from "./schemas";
import { shareLink, visiblePartOf } from "./sharesRepo";
import { type UpcomingMeeting, upcomingMeetingsAmong } from "./upcomingMeetings";

export async function connectCalendarStartAction(
  csrfToken: string | null,
): Promise<ActionResult<{ url: string }>> {
  const csrf = await guardCsrf(csrfToken);
  if (!csrf.ok) return { ok: false, error: { id: ERROR_IDS.AUTH_CSRF } };

  const { actor, db } = await createContext();
  if (actor === null) return { ok: false, error: { id: ERROR_IDS.AUTH_SESSION_DEAD } };

  const unavailable = consentUnavailable();
  if (unavailable !== null) return clientErr(unavailable);

  const signal = SIG();
  if (!(await isSchedulerOn(db, signal))) return clientErr(schedulerSwitchedOff().error);
  const connection = await readCalendarConnection(db, actor.id, signal);
  if (connection.state === "needs_gmail") {
    return clientErr(
      new AppError(ERROR_IDS.SCHED_CALENDAR_NOT_CONNECTED, "no connected Gmail mailbox", {}),
    );
  }

  return ok(
    await startPersonalConsent(
      { userId: actor.id, calendar: true, statePrefix: CALENDAR_CONNECT_STATE_PREFIX },
      signal,
    ),
  );
}

async function writeAsActor<T>(
  label: string,
  csrfToken: string | null,
  write: (db: Db, actor: PermSetUser, signal: AbortSignal) => Promise<Result<T, AppError>>,
): Promise<ActionResult<T>> {
  const csrf = await guardCsrf(csrfToken);
  if (!csrf.ok) return { ok: false, error: { id: ERROR_IDS.AUTH_CSRF } };

  const { actor, db } = await createContext();
  if (actor === null) return { ok: false, error: { id: ERROR_IDS.AUTH_SESSION_DEAD } };

  return toClientResult(await guardWrite(label, actor.id, () => write(db, actor, SIG())));
}

function writeWhileOn<T>(
  label: string,
  csrfToken: string | null,
  write: (db: Db, actor: PermSetUser, signal: AbortSignal) => Promise<Result<T, AppError>>,
): Promise<ActionResult<T>> {
  return writeAsActor(label, csrfToken, async (db, actor, signal) =>
    (await isSchedulerOn(db, signal)) ? write(db, actor, signal) : schedulerSwitchedOff(),
  );
}

function parseArgs<T>(schema: z.ZodType<T>, args: unknown): Result<T, AppError> {
  const parsed = schema.safeParse(args);
  if (parsed.success) return ok(parsed.data);
  return err(new AppError(ERROR_IDS.SCHED_INPUT_INVALID, "invalid scheduling request"));
}

function savedLink(link: { id: string; meetingName: string; url: string }): SavedLink {
  return { id: link.id, name: link.meetingName, url: link.url };
}

export async function createLinkAction(
  input: LinkInput,
  csrfToken: string | null = null,
): Promise<ActionResult<SavedLink>> {
  return writeWhileOn("createLinkAction", csrfToken, async (db, actor, signal) => {
    const made = await createLink(db, actor, input, signal);
    return made.ok ? ok(savedLink(made.value)) : made;
  });
}

export async function updateLinkAction(
  args: { id: string; input: LinkInput },
  csrfToken: string | null = null,
): Promise<ActionResult<SavedLink>> {
  return writeWhileOn("updateLinkAction", csrfToken, async (db, actor, signal) => {
    const target = parseArgs(linkIdInput, args);
    if (!target.ok) return target;
    const saved = await updateLink(db, actor, target.value.id, args.input, signal);
    return saved.ok ? ok(savedLink(saved.value)) : saved;
  });
}

export async function deleteLinkAction(
  args: { id: string },
  csrfToken: string | null = null,
): Promise<ActionResult<{ id: string }>> {
  return writeAsActor("deleteLinkAction", csrfToken, async (db, actor, signal) => {
    const target = parseArgs(linkIdInput, args);
    return target.ok ? deleteLink(db, actor, target.value.id, signal) : target;
  });
}

export async function shareLinkAction(
  args: { linkId: string; dealId: string | null; personId: string | null; omitHidden?: boolean },
  csrfToken: string | null = null,
): Promise<ActionResult<{ url: string }>> {
  return writeWhileOn("shareLinkAction", csrfToken, async (db, actor, signal) => {
    const parsed = parseArgs(shareInput, args);
    if (!parsed.ok) return parsed;
    const { omitHidden, ...asked } = parsed.value;
    const target = omitHidden ? await visiblePartOf(db, actor, asked, signal) : asked;
    return shareLink(db, actor, target, signal);
  });
}

export async function upcomingMeetingsAction(
  args: { activityIds: string[] },
  csrfToken: string | null = null,
): Promise<ActionResult<UpcomingMeeting[]>> {
  return writeAsActor("upcomingMeetingsAction", csrfToken, async (db, actor, signal) => {
    const asked = parseArgs(selectedActivitiesInput, args);
    if (!asked.ok) return asked;
    return ok(await upcomingMeetingsAmong(db, actor, asked.value.activityIds, signal));
  });
}

export async function resendInviteAction(
  args: { activityId: string },
  csrfToken: string | null = null,
): Promise<ActionResult<{ queued: boolean }>> {
  return writeAsActor("resendInviteAction", csrfToken, async (db, actor, signal) => {
    const target = parseArgs(bookedActivityInput, args);
    return target.ok ? resendInvite(db, actor, target.value.activityId, signal) : target;
  });
}

export async function resendUnsentAction(
  csrfToken: string | null = null,
): Promise<ActionResult<RequeueOutcome>> {
  return writeAsActor("resendUnsentAction", csrfToken, async (db, actor, signal) => {
    const connection = await readCalendarConnection(db, actor.id, signal);
    if (connection.state !== "ready") {
      return err(new AppError(ERROR_IDS.SCHED_CALENDAR_NOT_CONNECTED, "calendar is not connected"));
    }
    return ok(await requeueUnsent(db, actor.id, signal));
  });
}
