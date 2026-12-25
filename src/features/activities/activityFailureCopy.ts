import { ERROR_IDS } from "@/constants/errorIds";
import type { ActionFailureCopy } from "@/lib/actionFailure";

const ARCHIVED_DEAL_ACTIVITY =
  "This deal is archived. Unarchive it from the Archive view of its pipeline to add or move activities onto it.";

const END_BEFORE_START =
  "The end is before the start. If it ends on another day, set the end date too.";

export const ACTIVITY_CREATE_COPY: ActionFailureCopy = {
  failed: "Could not create activity",
  retry: "add the activity",
  unconfirmed: "the activity was created",
  check: "Check for it before saving again.",
  byErrorId: {
    [ERROR_IDS.DEAL_ARCHIVED_NO_ACTIVITY]: ARCHIVED_DEAL_ACTIVITY,
    [ERROR_IDS.ACTIVITY_END_BEFORE_START]: END_BEFORE_START,
  },
};

export const ACTIVITY_SAVE_COPY: ActionFailureCopy = {
  failed: "Could not save activity",
  retry: "save the activity",
  unconfirmed: "the activity was saved",
  check: "Check it before saving again.",
  byErrorId: {
    [ERROR_IDS.DEAL_ARCHIVED_NO_ACTIVITY]: ARCHIVED_DEAL_ACTIVITY,
    [ERROR_IDS.ACTIVITY_END_BEFORE_START]: END_BEFORE_START,
    [ERROR_IDS.ACTIVITY_BOOKED_NEEDS_TIME]:
      "This meeting was booked through a link, so it needs a time. Delete it to cancel the meeting.",
  },
};

export const ACTIVITY_DELETE_COPY: ActionFailureCopy = {
  failed: "Could not delete activity",
  retry: "delete the activity",
  unconfirmed: "whether the activity was deleted",
  check: "It may or may not be gone, so check before trying again.",
};

export const ACTIVITY_COMPLETE_COPY: ActionFailureCopy = {
  failed: "Could not update activity",
  retry: "change the activity",
  unconfirmed: "the activity was updated",
  check: "Check whether it is done before trying again.",
};
