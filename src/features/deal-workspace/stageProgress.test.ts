import { describe, expect, it } from "vitest";
import { localZone } from "@/test/localZone";
import { buildStageProgress, timeInStageDays } from "./stageProgress";

const now = new Date("2026-07-08T00:00:00Z");

describe("stage progress", () => {
  it("counts whole days in stage", () => {
    expect(timeInStageDays(new Date("2026-07-02T00:00:00Z"), now, localZone())).toBe(6);
  });

  it("marks the current chip, prior chips passed, and flags rotting past threshold", () => {
    const stages = [
      { id: "s1", name: "Qualified", order: 0, rottingDays: 30 },
      { id: "s2", name: "Proposal", order: 1, rottingDays: 3 },
      { id: "s3", name: "Negotiation", order: 2, rottingDays: 30 },
    ];
    const deal = {
      stageId: "s2",
      stageEnteredAt: new Date("2026-07-02T00:00:00Z"),
      lastActivityAt: null,
    };
    const p = buildStageProgress(deal, stages, now, localZone());
    expect(p.chips.map((c) => c.current)).toEqual([false, true, false]);
    expect(p.chips.map((c) => c.passed)).toEqual([true, false, false]);
    expect(p.daysInStage).toBe(6);
    expect(p.rotting).toBe(true);
    expect(p.chips.map((c) => c.days)).toEqual([0, 6, 0]);
  });

  it("a recent done activity keeps the deal from rotting while days in stage still counts from entry", () => {
    const stages = [{ id: "s2", name: "Proposal", order: 0, rottingDays: 3 }];
    const deal = {
      stageId: "s2",
      stageEnteredAt: new Date("2026-07-02T00:00:00Z"),
      lastActivityAt: new Date("2026-07-07T00:00:00Z"),
    };
    const p = buildStageProgress(deal, stages, now, localZone());
    expect(p.daysInStage).toBe(6);
    expect(p.rotting).toBe(false);
  });

  it("a last activity older than the stage entry does not reset the clock", () => {
    const stages = [{ id: "s2", name: "Proposal", order: 0, rottingDays: 3 }];
    const deal = {
      stageId: "s2",
      stageEnteredAt: new Date("2026-07-02T00:00:00Z"),
      lastActivityAt: new Date("2026-06-01T00:00:00Z"),
    };
    expect(buildStageProgress(deal, stages, now, localZone()).rotting).toBe(true);
  });
});
