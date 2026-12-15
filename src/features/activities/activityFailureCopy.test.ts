import { describe, expect, it } from "vitest";
import { ERROR_IDS } from "@/constants/errorIds";
import { actionFailureMessage } from "@/lib/actionFailure";
import { ACTIVITY_CREATE_COPY, ACTIVITY_SAVE_COPY } from "./activityFailureCopy";

describe("activity failure on an archived deal", () => {
  it.each([
    ["create", ACTIVITY_CREATE_COPY],
    ["save", ACTIVITY_SAVE_COPY],
  ])("tells the user to unarchive the deal on %s instead of showing a bare error code", (_, copy) => {
    const msg = actionFailureMessage(copy, { id: ERROR_IDS.DEAL_ARCHIVED_NO_ACTIVITY });
    expect(msg).toMatch(/^This deal is archived\./);
    expect(msg).toMatch(/unarchive it from the Archive view/i);
  });
});
