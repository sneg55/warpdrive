import { ERROR_IDS } from "@/constants/errorIds";

export interface DealActionErrorContent {
  title: string;
  body: string;
}

const GENERIC: DealActionErrorContent = {
  title: "Couldn't save your change",
  body: "Something went wrong. Please refresh and try again.",
};

const CONTENT: Record<string, DealActionErrorContent> = {
  [ERROR_IDS.PERM_DENIED]: {
    title: "You don't have permission",
    body: "Only the deal owner (or an admin) can make this change. Ask the owner to update it or to hand over the deal.",
  },
  [ERROR_IDS.DEAL_PRECONDITION]: {
    title: "This deal changed elsewhere",
    body: "This deal changed while you were editing. We've reloaded it, please try your change again.",
  },
  [ERROR_IDS.DEAL_NOT_FOUND]: {
    title: "Deal not available",
    body: "This deal is no longer available to you. It may have been deleted or its visibility changed.",
  },
  [ERROR_IDS.DEAL_LOST_REASON_MISSING]: {
    title: "A lost reason is required",
    body: "Your workspace requires a lost reason. Pick a lost reason from the list to mark this deal as lost.",
  },
  [ERROR_IDS.DEAL_LOST_REASON_INVALID]: {
    title: "Lost reason not available",
    body: "That lost reason is no longer available. Refresh the page and pick another one.",
  },
  [ERROR_IDS.AUTH_SESSION_DEAD]: {
    title: "Your session expired",
    body: "Please sign in again to continue.",
  },
  E_AUTH_CSRF: {
    title: "Your session expired",
    body: "Please refresh the page and try again.",
  },
};

export function dealActionErrorContent(errorId?: string): DealActionErrorContent {
  if (errorId === undefined) return GENERIC;
  return CONTENT[errorId] ?? GENERIC;
}
