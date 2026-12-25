import { describe, expect, it } from "vitest";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import type { SchedulingLink } from "@/db/schema/scheduling";
import { bookingAnswersSchema, inviteeFieldsSchema } from "./schemas";
import { slotRuleOf } from "./slots";
import { general, hours } from "./slotTestRules";

function link(overrides: Partial<SchedulingLink> = {}): SchedulingLink {
  return {
    id: "link",
    ownerId: "owner",
    kind: "general",
    meetingName: "Intro",
    durationMinutes: 30,
    description: null,
    location: null,
    videoMode: "none",
    videoUrl: null,
    companyName: null,
    footer: null,
    activityTypeId: "type",
    inviteeFields: [],
    requiresEmailCode: false,
    timeZone: "UTC",
    weeklyHours: hours(["1"], [540, 660]),
    bufferBeforeMinutes: 0,
    bufferAfterMinutes: 0,
    minimumNoticeMinutes: 0,
    daysAhead: 60,
    openFrom: null,
    openUntil: null,
    offeredStarts: null,
    createdAt: new Date(0),
    updatedAt: new Date(0),
    deletedAt: null,
    ...overrides,
  };
}

function thrownBy(run: () => unknown): unknown {
  try {
    run();
  } catch (error) {
    return error;
  }
  return undefined;
}

describe("slotRuleOf", () => {
  it("carries each setting of a general link into its own rule field", () => {
    const settings = {
      timeZone: "Europe/Berlin",
      bufferBeforeMinutes: 5,
      bufferAfterMinutes: 10,
      minimumNoticeMinutes: 120,
      daysAhead: 7,
      openFrom: "2026-07-01",
      openUntil: "2026-07-31",
    };
    expect(slotRuleOf(link(settings))).toEqual(general(settings));
  });

  it("reads a specific link's starts as instants", () => {
    const rule = slotRuleOf(
      link({ kind: "specific", offeredStarts: ["2026-07-06T09:00:00.000Z"] }),
    );
    expect(rule).toEqual({
      kind: "specific",
      offeredStarts: [new Date("2026-07-06T09:00:00.000Z")],
    });
  });

  it.each([
    ["missing weekly hours", { weeklyHours: null }],
    ["a missing weekday", { weeklyHours: { "1": [] } as never }],
    ["an unreadable start", { kind: "specific" as const, offeredStarts: ["tomorrow"] }],
  ])("throws SCHED_INPUT_INVALID on %s", (_name, overrides) => {
    const error = thrownBy(() => slotRuleOf(link(overrides)));
    expect(error).toBeInstanceOf(AppError);
    expect((error as AppError).id).toBe(ERROR_IDS.SCHED_INPUT_INVALID);
  });
});

describe("jsonb column schemas", () => {
  it("reads invitee fields and refuses a field without a required flag", () => {
    const field = { id: "a", label: "Company", required: true };
    expect(inviteeFieldsSchema.parse([field])).toEqual([field]);
    expect(inviteeFieldsSchema.safeParse([{ id: "a", label: "Company" }]).success).toBe(false);
  });

  it("reads booking answers and refuses a non-string value", () => {
    const answer = { fieldId: "a", label: "Company", value: "Acme" };
    expect(bookingAnswersSchema.parse([answer])).toEqual([answer]);
    expect(bookingAnswersSchema.safeParse([{ ...answer, value: 1 }]).success).toBe(false);
  });
});
