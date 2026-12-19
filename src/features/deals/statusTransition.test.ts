import { describe, expect, it } from "vitest";
import { applyStatusTransition, type DealPatch } from "./statusTransition";

const FIRST = new Date("2026-01-01T00:00:00.000Z");
const LATER = new Date("2026-02-01T00:00:00.000Z");

describe("applyStatusTransition", () => {
  it("preserves wonTime when an already won deal is marked won again", () => {
    const patch: DealPatch = {};
    applyStatusTransition(patch, "won", undefined, LATER, {
      status: "won",
      wonTime: FIRST,
      lostTime: null,
    });
    expect(patch.status).toBe("won");
    expect(patch.wonTime).toBe(FIRST);
    expect(patch.lostTime).toBeNull();
    expect(patch.lostReason).toBeNull();
  });

  it("preserves lostTime when an already lost deal is marked lost again", () => {
    const patch: DealPatch = {};
    applyStatusTransition(patch, "lost", " Too pricey ", LATER, {
      status: "lost",
      wonTime: null,
      lostTime: FIRST,
    });
    expect(patch.status).toBe("lost");
    expect(patch.lostTime).toBe(FIRST);
    expect(patch.lostReason).toBe("Too pricey");
    expect(patch.wonTime).toBeNull();
  });

  it("preserves lostTime and existing reason when an already lost deal is marked lost without a new reason", () => {
    const patch: DealPatch = {};
    applyStatusTransition(patch, "lost", undefined, LATER, {
      status: "lost",
      wonTime: null,
      lostTime: FIRST,
    });
    expect(patch.status).toBe("lost");
    expect(patch.lostTime).toBe(FIRST);
    expect(patch.lostReason).toBeUndefined();
    expect(patch.wonTime).toBeNull();
  });

  it("stamps wonTime when an open deal is marked won", () => {
    const patch: DealPatch = {};
    applyStatusTransition(patch, "won", undefined, FIRST, {
      status: "open",
      wonTime: null,
      lostTime: null,
    });
    expect(patch.wonTime).toBe(FIRST);
  });

  it("stamps a new lostTime when a won deal is marked lost", () => {
    const patch: DealPatch = {};
    applyStatusTransition(patch, "lost", "No budget", FIRST, {
      status: "won",
      wonTime: LATER,
      lostTime: null,
    });
    expect(patch.lostTime).toBe(FIRST);
    expect(patch.wonTime).toBeNull();
  });
});
