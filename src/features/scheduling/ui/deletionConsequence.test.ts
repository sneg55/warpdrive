import { describe, expect, it } from "vitest";
import type { UpcomingMeeting } from "../upcomingMeetings";
import { bulkDeletionConsequence } from "./deletionConsequence";

const sentTo = (inviteeName: string): UpcomingMeeting => ({ inviteeName, invite: "sent" });
const notSentTo = (inviteeName: string): UpcomingMeeting => ({ inviteeName, invite: "not_sent" });

describe("what deleting several activities does to booked meetings", () => {
  it("is nothing when none of them is an upcoming booked meeting", () => {
    expect(bulkDeletionConsequence([], 3)).toBeNull();
  });

  it("reads as a single deletion when one activity is selected", () => {
    expect(bulkDeletionConsequence([sentTo("Jane Doe")], 1)).toBe(
      "Deleting this activity cancels the meeting and emails Jane Doe.",
    );
  });

  it.each([
    [
      [sentTo("Jane Doe")],
      "These activities include a booked meeting. Deleting it cancels the meeting and emails Jane Doe.",
    ],
    [
      [notSentTo("Jane Doe")],
      "These activities include a booked meeting. Deleting it cancels the meeting.",
    ],
    [
      [sentTo("Jane Doe"), notSentTo("Bob Roe"), sentTo("Ann Poe")],
      "These activities include 3 booked meetings. Deleting them cancels the meetings and emails Jane Doe and Ann Poe.",
    ],
    [
      [sentTo("Jane Doe"), sentTo("Jane Doe")],
      "These activities include 2 booked meetings. Deleting them cancels the meetings and emails Jane Doe.",
    ],
    [
      ["A", "B", "C", "D", "E"].map(sentTo),
      "These activities include 5 booked meetings. Deleting them cancels the meetings and emails A, B, C, and 2 others.",
    ],
    [
      ["A", "B", "C", "D"].map(sentTo),
      "These activities include 4 booked meetings. Deleting them cancels the meetings and emails A, B, C, and D.",
    ],
  ])("names the invitees who are emailed, case %#", (meetings, sentence) => {
    expect(bulkDeletionConsequence(meetings, 10)).toBe(sentence);
  });
});
