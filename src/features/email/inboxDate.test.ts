import { afterEach, describe, expect, it, vi } from "vitest";
import { formatInboxListDate, formatReaderDate, formatTimelineEmailDate } from "./inboxDate";

const NOW = new Date("2026-07-09T12:00:00Z");
const UTC = "UTC";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("formatInboxListDate", () => {
  it("formats a current-year date as short month + day (Pipedrive 'Jul 2'), no time or year", () => {
    const out = formatInboxListDate("2026-07-02T10:14:50Z", UTC, NOW);
    expect(out).toMatch(/^Jul\s+2$/);
    expect(out).not.toMatch(/\d{4}/);
    expect(out).not.toMatch(/:/);
  });

  it("includes the year for an older message", () => {
    expect(formatInboxListDate("2024-12-24T12:00:00Z", UTC, NOW)).toMatch(
      /[A-Z][a-z]{2}\s+\d+,\s+2024/,
    );
  });

  it("returns empty string for null / unset / invalid", () => {
    expect(formatInboxListDate(null, UTC, NOW)).toBe("");
    expect(formatInboxListDate("", UTC, NOW)).toBe("");
    expect(formatInboxListDate("not-a-date", UTC, NOW)).toBe("");
  });
});

describe("formatReaderDate", () => {
  it("formats like Pipedrive: long month + day with a relative age, no seconds", () => {
    const out = formatReaderDate("2026-06-10T09:00:00Z", UTC, NOW);
    expect(out).toMatch(/^June\s+10\s+\(29 days ago\)$/);
    expect(out).not.toMatch(/:/);
  });

  it("says (today) and (yesterday) for the most recent messages", () => {
    expect(formatReaderDate("2026-07-09T08:00:00Z", UTC, NOW)).toMatch(/\(today\)$/);
    expect(formatReaderDate("2026-07-08T08:00:00Z", UTC, NOW)).toMatch(/\(yesterday\)$/);
  });

  it("includes the year for a message from a previous year", () => {
    expect(formatReaderDate("2024-12-24T12:00:00Z", UTC, NOW)).toMatch(/December\s+24,\s+2024/);
  });

  it("returns empty string for null / unset / invalid", () => {
    expect(formatReaderDate(null, UTC, NOW)).toBe("");
    expect(formatReaderDate("", UTC, NOW)).toBe("");
    expect(formatReaderDate("not-a-date", UTC, NOW)).toBe("");
  });
});

describe("formatTimelineEmailDate", () => {
  const now = new Date("2026-08-18T17:05:00Z");

  it("shows time of day plus a relative age for today", () => {
    const out = formatTimelineEmailDate("2026-08-18T17:04:00Z", UTC, now);

    expect(out).toMatch(/\(a minute ago\)$/);
  });

  it("shows minutes for a message under an hour old", () => {
    expect(formatTimelineEmailDate("2026-08-18T16:54:00Z", UTC, now)).toMatch(
      /\(11 minutes ago\)$/,
    );
  });

  it("shows hours for a message under a day old", () => {
    expect(formatTimelineEmailDate("2026-08-18T14:05:00Z", UTC, now)).toMatch(/\(3 hours ago\)$/);
  });

  it("shows days beyond that", () => {
    expect(formatTimelineEmailDate("2026-08-15T17:05:00Z", UTC, now)).toMatch(/\(3 days ago\)$/);
  });

  it("returns an empty string for a null or unparseable value", () => {
    expect(formatTimelineEmailDate(null, UTC, now)).toBe("");
    expect(formatTimelineEmailDate("not a date", UTC, now)).toBe("");
  });
});

describe("viewer zone", () => {
  const instant = "2026-07-02T15:30:00Z";

  it("formatTimelineEmailDate renders the time of day in the given zone", () => {
    const now = new Date("2026-07-02T15:31:00Z");
    expect(formatTimelineEmailDate(instant, "Asia/Tokyo", now)).toBe("12:30 AM (a minute ago)");
    expect(formatTimelineEmailDate(instant, "America/New_York", now)).toBe(
      "11:30 AM (a minute ago)",
    );
  });

  it("formatInboxListDate picks the calendar day in the given zone", () => {
    expect(formatInboxListDate(instant, "Asia/Tokyo", NOW)).toBe("Jul 3");
    expect(formatInboxListDate(instant, "America/New_York", NOW)).toBe("Jul 2");
  });

  it("formatInboxListDate decides same-year in the given zone", () => {
    const newYear = "2026-01-01T02:00:00Z";
    const now = new Date("2026-07-09T12:00:00Z");
    expect(formatInboxListDate(newYear, "America/New_York", now)).toBe("Dec 31, 2025");
    expect(formatInboxListDate(newYear, "Asia/Tokyo", now)).toBe("Jan 1");
  });

  it("formatInboxListDate takes the current year from the precomputed value when given", () => {
    expect(formatInboxListDate("2025-07-02T15:30:00Z", "UTC", NOW, 2025)).toBe("Jul 2");
    expect(formatInboxListDate("2026-07-02T15:30:00Z", "UTC", NOW, 2025)).toBe("Jul 2, 2026");
  });

  it("formatReaderDate says yesterday by the zone's calendar, not the process zone", () => {
    vi.stubEnv("TZ", "Pacific/Kiritimati");
    const now = new Date("2026-07-09T03:00:00Z");
    const sent = "2026-07-08T20:00:00Z";
    expect(formatReaderDate(sent, "America/New_York", now)).toBe("July 8 (today)");
    expect(formatReaderDate(sent, "Asia/Tokyo", now)).toBe("July 9 (today)");
    expect(formatReaderDate("2026-07-07T20:00:00Z", "America/New_York", now)).toBe(
      "July 7 (yesterday)",
    );
  });
});

describe("formatTimelineEmailDate rounding", () => {
  const now = new Date("2026-08-18T17:00:00Z");

  it("rounds an age down, as X messages do", () => {
    expect(formatTimelineEmailDate("2026-08-18T15:30:00Z", UTC, now)).toMatch(/\(1 hour ago\)$/);
    expect(formatTimelineEmailDate("2026-08-17T05:00:00Z", UTC, now)).toMatch(/\(1 day ago\)$/);
  });
});
