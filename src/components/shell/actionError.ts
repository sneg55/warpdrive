import { ERROR_IDS } from "@/constants/errorIds";
import { MOVE_TARGET_ERRORS } from "@/constants/moveTargetErrors";
import { deniedContent } from "@/features/permissions/deniedMessage";
import { type ActionFailureCopy, actionFailureMessage } from "@/lib/actionFailure";
import { extensionErrorText } from "@/lib/extensionErrors";
import { asClientError, type ReportedError } from "@/types/reportedError";

export interface ActionErrorContent {
  title: string;
  body: string;
}

const GENERIC: ActionErrorContent = {
  title: "Couldn't complete that action",
  body: "Something went wrong and your change wasn't saved. Please refresh and try again.",
};

const CONTENT: Record<string, ActionErrorContent> = {
  ...MOVE_TARGET_ERRORS,
  [ERROR_IDS.AUTH_SESSION_DEAD]: {
    title: "Your session expired",
    body: "Please sign in again to continue.",
  },
  [ERROR_IDS.AUTH_CSRF]: {
    title: "Your session expired",
    body: "Please refresh the page and try again.",
  },
  [ERROR_IDS.PERM_TEAM_MAILBOX_MEMBER_REQUIRED]: {
    title: "You don't have permission",
    body: "Only members of this team mailbox can do this. Check with your organization admin, who can add you to it.",
  },
  [ERROR_IDS.PERM_TEAM_MAILBOX_ADMIN_REQUIRED]: {
    title: "You don't have permission",
    body: "Only admins can manage team mailboxes. Check with your organization admin.",
  },
  [ERROR_IDS.LEAD_CONVERT_NO_PIPELINE]: {
    title: "No pipeline to convert into",
    body: "Create a pipeline in Settings, then convert this lead again.",
  },
  [ERROR_IDS.LEAD_ALREADY_CONVERTED]: {
    title: "This lead is already converted",
    body: "It already has a deal. Refresh the page to see the current state.",
  },
  [ERROR_IDS.UI_STALE_BUILD]: {
    title: "Warpdrive was updated",
    body: `This page is out of date. Reload the page, then try again. (${ERROR_IDS.UI_STALE_BUILD})`,
  },
  [ERROR_IDS.UI_ACTION_UNCONFIRMED]: {
    title: "We could not confirm that change",
    body: `The request did not get an answer, so it may not have been saved. Check the record before trying again. (${ERROR_IDS.UI_ACTION_UNCONFIRMED})`,
  },
  [ERROR_IDS.DEAL_FILTER_INVALID]: {
    title: "One of these conditions isn't valid",
    body: "Check each condition's value: a number field needs a number, and a date field needs a date.",
  },
  [ERROR_IDS.DEAL_BULK_ARCHIVE_PARTIAL]: {
    title: "Some deals weren't archived",
    body: "Deals you can't edit stayed in the list. The rest moved to the Archive tab.",
  },
  [ERROR_IDS.DEAL_BULK_STAGE_PARTIAL]: {
    title: "Some deals weren't moved",
    body: "Won, lost, and deals you can't edit kept their stage. The rest moved.",
  },
  [ERROR_IDS.DEAL_BULK_OWNER_PARTIAL]: {
    title: "Some deals kept their owner",
    body: "You can't change the owner of some of these deals, or they no longer exist. The rest now belong to the new owner.",
  },
  [ERROR_IDS.DEAL_BULK_OWNER_NONE]: {
    title: "No deal changed owner",
    body: "You can't change the owner of these deals, or they no longer exist.",
  },
};

const SAME_FOR_EVERY_ACTION: ReadonlySet<string> = new Set([
  ERROR_IDS.PERM_DENIED,
  ERROR_IDS.AUTH_SESSION_DEAD,
  ERROR_IDS.AUTH_CSRF,
]);

export function actionErrorContent(
  error?: ReportedError,
  copy?: ActionFailureCopy,
): ActionErrorContent {
  const client = asClientError(error);
  if (client === undefined) return GENERIC;
  if (client.id === ERROR_IDS.PERM_DENIED) return deniedContent(client.denial);
  const content = CONTENT[client.id] ?? extensionErrorText(client.id) ?? GENERIC;
  if (copy === undefined || SAME_FOR_EVERY_ACTION.has(client.id)) return content;
  return { title: content.title, body: actionFailureMessage(copy, client) };
}
