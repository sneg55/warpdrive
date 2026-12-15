import { ERROR_IDS } from "@/constants/errorIds";
import type { ActionFailureCopy } from "@/lib/actionFailure";

const ARCHIVED_DEAL_ACTIVITY =
  "This deal is archived. Unarchive it from the Archive view of its pipeline to add or move activities onto it.";

export const ACTIVITY_CREATE_COPY: ActionFailureCopy = {
  failed: "Could not create activity",
  retry: "add the activity",
  unconfirmed: "the activity was created",
  check: "Check for it before saving again.",
  byErrorId: { [ERROR_IDS.DEAL_ARCHIVED_NO_ACTIVITY]: ARCHIVED_DEAL_ACTIVITY },
};

export const ACTIVITY_SAVE_COPY: ActionFailureCopy = {
  failed: "Could not save activity",
  retry: "save the activity",
  unconfirmed: "the activity was saved",
  check: "Check it before saving again.",
  byErrorId: { [ERROR_IDS.DEAL_ARCHIVED_NO_ACTIVITY]: ARCHIVED_DEAL_ACTIVITY },
};
