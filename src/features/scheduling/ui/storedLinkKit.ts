import type { RouterOutputs } from "@/lib/trpc-client";
import { linkInput } from "../schemas";
import { newDraft, toLinkInput } from "./linkDraft";
import { LINK_ID, MEETING_TYPE } from "./schedulerTestKit";

type StoredLink = RouterOutputs["scheduling"]["link"];

export function storedLink(patch: Partial<StoredLink> = {}): StoredLink {
  const draft = newDraft("general", {
    companyName: null,
    activityTypeId: MEETING_TYPE,
    timeZone: "Europe/Berlin",
  });
  const input = linkInput.parse(toLinkInput({ ...draft, meetingName: "Intro call" }));
  if (input.kind !== "general") throw new TypeError("expected a general link");
  return {
    ...input,
    id: LINK_ID,
    ownerId: LINK_ID,
    offeredStarts: null,
    activityTypeArchived: false,
    createdAt: new Date("2029-01-01T00:00:00Z"),
    updatedAt: new Date("2029-01-01T00:00:00Z"),
    deletedAt: null,
    ...patch,
  };
}
