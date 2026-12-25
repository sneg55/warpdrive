import { describe, expect, it } from "vitest";
import { browserTimeZone } from "@/lib/browserTimeZone";
import { resolveTimeZone } from "@/lib/localDayRange";
import { composeDueAt } from "./activityTime";
import { fmtDue } from "./dueLabel";

const localZone = resolveTimeZone(browserTimeZone());
const allDayIso = composeDueAt("2026-08-31", "", localZone).iso;
const timedIso = composeDueAt("2026-08-31", "14:30", localZone).iso;

describe("fmtDue", () => {
  it("shows the time on an activity that has one", () => {
    const label = fmtDue(timedIso, false, localZone);
    expect(label).toMatch(/\d/);
    expect(label).not.toBe("-");
  });

  it("shows the day alone when no time was set", () => {
    const label = fmtDue(allDayIso, true, localZone);
    expect(label).not.toMatch(/00:00|12:00|AM|PM/i);
    expect(label).toMatch(/31/);
  });

  it("renders a dash when there is no date at all", () => {
    expect(fmtDue(null, false, "UTC")).toBe("-");
  });

  it("renders the same instant in the zone it is given", () => {
    const iso = "2026-08-31T15:30:00Z";
    expect(fmtDue(iso, false, "Asia/Tokyo")).toBe("Sep 1, 12:30 AM");
    expect(fmtDue(iso, false, "America/New_York")).toBe("Aug 31, 11:30 AM");
    expect(fmtDue(iso, true, "Asia/Tokyo")).toBe("Sep 1");
  });
});
