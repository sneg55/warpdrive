import type { ActionFailureCopy } from "@/lib/actionFailure";

export const NOTE_SAVE_COPY: ActionFailureCopy = {
  failed: "Could not save note",
  retry: "save the note",
  unconfirmed: "the note was saved",
  check: "Check it before saving again.",
};

export const NOTE_PIN_COPY: ActionFailureCopy = {
  failed: "Could not update note",
  retry: "pin or unpin the note",
  unconfirmed: "the note was updated",
  check: "Check whether it is pinned before trying again.",
};

export const NOTE_DELETE_COPY: ActionFailureCopy = {
  failed: "Could not delete note",
  retry: "delete the note",
  unconfirmed: "whether the note was deleted",
  check: "It may or may not be gone, so check before trying again.",
};
