import { ERROR_IDS } from "@/constants/errorIds";

export const MOVE_TARGET_ERRORS: Readonly<Record<string, { title: string; body: string }>> = {
  [ERROR_IDS.PIPELINE_NOT_FOUND]: {
    title: "That pipeline isn't available",
    body: "It no longer exists, is archived, or isn't shared with you, so nothing was changed. Refresh the page and pick another pipeline.",
  },
  [ERROR_IDS.DEAL_STAGE_MISMATCH]: {
    title: "That stage isn't available",
    body: "It is no longer part of the pipeline, so nothing was changed. Refresh the page and pick another stage.",
  },
};
