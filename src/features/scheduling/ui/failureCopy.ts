import { ERROR_IDS } from "@/constants/errorIds";
import type { ActionFailureCopy } from "@/lib/actionFailure";
import { SCHEDULER_STRINGS } from "./strings";

const NO_GOOGLE = SCHEDULER_STRINGS.connection.needsGmail.google_not_configured;
const NO_GMAIL = SCHEDULER_STRINGS.connection.needsGmail.no_mailbox;
const CONNECT_FIRST = "Connect Google Calendar on the Meeting scheduler page first.";

const SWITCHED_OFF = {
  [ERROR_IDS.SCHED_SWITCHED_OFF]:
    "The meeting scheduler has been turned off for your company. Reload the page.",
};

const LINK_ERRORS = {
  ...SWITCHED_OFF,
  [ERROR_IDS.SCHED_CALENDAR_NOT_CONNECTED]: CONNECT_FIRST,
  [ERROR_IDS.SCHED_LINK_NOT_FOUND]: SCHEDULER_STRINGS.editor.gone,
  [ERROR_IDS.ACTIVITY_TYPE_INVALID]: SCHEDULER_STRINGS.problems.archivedType,
  [ERROR_IDS.SCHED_INPUT_INVALID]:
    "Something in this link is not allowed, or a chosen time has passed.",
};

export const LINK_SAVE_COPY: ActionFailureCopy = {
  failed: "The link could not be saved",
  retry: "save the link",
  unconfirmed: "the link was saved",
  check: "Check your links before saving again.",
  byErrorId: LINK_ERRORS,
};

export const LINK_DELETE_COPY: ActionFailureCopy = {
  failed: "The link could not be deleted",
  retry: "delete the link",
  unconfirmed: "the link was deleted",
  check: "Reload the page to check.",
  byErrorId: LINK_ERRORS,
};

export const SHARE_COPY: ActionFailureCopy = {
  failed: "The link could not be shared. Choose it again.",
  retry: "choose the link",
  unconfirmed: "the link was shared",
  check: "Choose it again.",
  byErrorId: {
    ...SWITCHED_OFF,
    [ERROR_IDS.SCHED_LINK_NOT_FOUND]: "This link was deleted. Choose another one.",
    [ERROR_IDS.DEAL_NOT_FOUND]: "You can no longer see this deal. Reload the page.",
    [ERROR_IDS.CONTACT_NOT_FOUND]: "You can no longer see this person. Reload the page.",
  },
};

export const CONNECT_COPY: ActionFailureCopy = {
  failed: "Google could not be opened",
  retry: "connect",
  unconfirmed: "that Google can be opened",
  check: "Try again.",
  byErrorId: {
    ...SWITCHED_OFF,
    [ERROR_IDS.GMAIL_NOT_CONFIGURED]: NO_GOOGLE,
    [ERROR_IDS.SCHED_CALENDAR_NOT_CONNECTED]: NO_GMAIL,
  },
};

export const RESEND_COPY: ActionFailureCopy = {
  failed: "The updates could not be sent again",
  retry: "send them",
  unconfirmed: "the updates are on their way",
  check: "Reload the page to check.",
  byErrorId: { [ERROR_IDS.SCHED_CALENDAR_NOT_CONNECTED]: "Connect Google Calendar first." },
};

const API_DISABLED =
  "The Google Calendar API is not turned on for this server. Ask your administrator to enable it.";

export function resendInviteCopy(hostName: string): ActionFailureCopy {
  return {
    failed: "The invite could not be sent again",
    retry: "send the invite",
    unconfirmed: "the invite is on its way",
    check: "Reload the page to check.",
    byErrorId: {
      [ERROR_IDS.SCHED_CALENDAR_NOT_CONNECTED]: `${hostName}'s Google Calendar is not connected. The invite goes out once it is connected on the Meeting scheduler page.`,
      [ERROR_IDS.SCHED_BOOKING_STARTED]:
        "This meeting has already started, so its invite can no longer be sent.",
      [ERROR_IDS.SCHED_BOOKING_NOT_FOUND]: "This meeting was cancelled. Reload the page.",
      [ERROR_IDS.ACTIVITY_NOT_FOUND]: "This activity no longer exists. Reload the page.",
    },
  };
}

export function inviteProblem(errorId: string, hostName: string): string {
  const problems: Readonly<Record<string, string>> = {
    [ERROR_IDS.SCHED_CALENDAR_API_DISABLED]: API_DISABLED,
    [ERROR_IDS.SCHED_CALENDAR_DENIED]: `Google refused access to ${hostName}'s calendar.`,
    [ERROR_IDS.GMAIL_GRANT_REVOKED]: `Google no longer lets Warpdrive use ${hostName}'s account.`,
    [ERROR_IDS.SCHED_CALENDAR_NOT_CONNECTED]: `${hostName}'s Google Calendar is not connected.`,
    [ERROR_IDS.SCHED_CALENDAR_UNAVAILABLE]: "Google Calendar did not answer.",
  };
  return problems[errorId] ?? `Google Calendar did not accept it (${errorId}).`;
}

const CALENDAR_PROBLEMS: Readonly<Record<string, string>> = {
  [ERROR_IDS.SCHED_CALENDAR_API_DISABLED]: API_DISABLED,
  [ERROR_IDS.SCHED_CALENDAR_DENIED]:
    "Google refused access to your calendar. Connect it again and leave both calendar permissions ticked.",
  [ERROR_IDS.GMAIL_GRANT_REVOKED]:
    "Google no longer lets Warpdrive use your account. Reconnect it to go on.",
  [ERROR_IDS.SCHED_CALENDAR_NOT_CONNECTED]:
    "Your Google account was disconnected. Reconnect it to go on.",
  [ERROR_IDS.SCHED_CALENDAR_UNAVAILABLE]:
    "Google Calendar is not answering. It usually comes back by itself in a few minutes.",
};

export function calendarProblem(errorId: string): string {
  return CALENDAR_PROBLEMS[errorId] ?? `Your Google Calendar could not be read (${errorId}).`;
}
