import { describe, expect, it } from "vitest";
import { ERROR_IDS } from "@/constants/errorIds";
import { actionFailureMessage } from "@/lib/actionFailure";
import { ACTIVITY_CREATE_COPY, ACTIVITY_SAVE_COPY } from "./activityFailureCopy";

describe("activity failure on a booked meeting", () => {
  it("says to delete the meeting instead of clearing its time", () => {
    const msg = actionFailureMessage(ACTIVITY_SAVE_COPY, {
      id: ERROR_IDS.ACTIVITY_BOOKED_NEEDS_TIME,
    });

    expect(msg).toBe(
      "This meeting was booked through a link, so it needs a time. Delete it to cancel the meeting. (E_ACTIVITY_008)",
    );
  });
});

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

describe("activity failure on an end before the start", () => {
  it.each([
    ["create", ACTIVITY_CREATE_COPY],
    ["save", ACTIVITY_SAVE_COPY],
  ])("says how to end after midnight on %s", (_, copy) => {
    const msg = actionFailureMessage(copy, { id: ERROR_IDS.ACTIVITY_END_BEFORE_START });
    expect(msg).toBe(
      "The end is before the start. If it ends on another day, set the end date too. (E_ACTIVITY_007)",
    );
  });
});
