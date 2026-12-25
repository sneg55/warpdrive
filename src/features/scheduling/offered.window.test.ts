import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import { makeTestDb, type TestDb } from "@/test/db";
import { at, fakeDeps, seedHost, seedLink } from "./bookingFixtures.test-helpers";
import { insertBooking, signal, typeId } from "./linkFixtures.test-helpers";
import { offeredSlots } from "./offered";

const MS_PER_DAY = 86_400_000;
const BLOCK_MS = 28 * MS_PER_DAY;

let h: TestDb;
let meeting: string;

beforeAll(async () => {
  h = await makeTestDb();
  meeting = await typeId(h.db);
});
afterAll(async () => {
  await h.close();
});

const allWeek = [{ startMinute: 0, endMinute: 1440 }];
const roundTheClock = {
  1: allWeek,
  2: allWeek,
  3: allWeek,
  4: allWeek,
  5: allWeek,
  6: allWeek,
  7: allWeek,
};

async function setup(patch: Partial<Parameters<typeof seedLink>[1]> = {}) {
  const host = await seedHost(h.db);
  const made = await seedLink(h.db, { ownerId: host.id, activityTypeId: meeting, ...patch });
  const fake = fakeDeps();
  const freeBusy = vi.spyOn(fake.calendar, "freeBusy");
  const browse = async (from: Date, to: Date) => {
    const query = {
      link: made.link,
      hostId: host.id,
      range: { start: from, end: to },
      durationMinutes: made.link.durationMinutes,
      own: null,
      fresh: false,
    };
    const found = await offeredSlots(h.db, fake.deps, query, signal);
    return found.ok ? found.value.map((slot) => slot.toISOString()) : found.error.id;
  };
  const asked = () => freeBusy.mock.calls.map(([range]) => range);
  return { host, ...made, ...fake, browse, asked };
}

const day = (date: string) => new Date(`${date}T00:00:00.000Z`);

describe("browsing slots", () => {
  it("never calls Google for ranges outside what the link can offer", async () => {
    const { browse, calendar } = await setup();
    for (let i = 0; i < 300; i++) {
      const from = new Date(day("2050-01-01").getTime() + i * MS_PER_DAY);
      expect(await browse(from, new Date(from.getTime() + 42 * MS_PER_DAY))).toEqual([]);
    }
    expect(await browse(day("2029-11-01"), day("2029-12-01"))).toEqual([]);
    expect(calendar.calls).toEqual([]);
  });

  it("shares whole 28 day blocks between overlapping ranges", async () => {
    const { browse, asked } = await setup();
    await browse(day("2030-01-08"), day("2030-02-08"));
    const first = asked();
    expect(first).toHaveLength(3);
    for (const { start, end } of first) {
      expect(start.getTime() % BLOCK_MS).toBe(0);
      expect(end.getTime() - start.getTime()).toBe(BLOCK_MS);
    }
    await browse(day("2030-01-20"), day("2030-02-20"));
    expect(asked()).toHaveLength(3);
  });

  it("blocks slots on both sides of a block edge", async () => {
    const edge = Math.ceil(day("2030-01-08").getTime() / BLOCK_MS) * BLOCK_MS;
    const near = (minutes: number) => new Date(edge + minutes * 60_000);
    const { browse, calendar, asked } = await setup({ weeklyHours: roundTheClock });
    calendar.busy.push({ start: near(-30), end: near(30) }, { start: near(60), end: near(90) });
    expect(await browse(near(-60), near(120))).toEqual([
      near(-60).toISOString(),
      near(30).toISOString(),
      near(90).toISOString(),
    ]);
    expect(asked()).toHaveLength(2);
  });

  it("answers unavailable when any one block fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { browse, calendar } = await setup();
    await browse(day("2030-01-11"), day("2030-01-20"));
    calendar.failNext("freeBusy", new AppError(ERROR_IDS.SCHED_CALENDAR_UNAVAILABLE, "down"));
    expect(await browse(day("2030-01-11"), day("2030-02-20"))).toBe(ERROR_IDS.SCHED_UNAVAILABLE);
    vi.restoreAllMocks();
  });

  it("still says a booked one-time link is closed for a range with nothing in it", async () => {
    const made = await setup({
      kind: "specific",
      weeklyHours: null,
      offeredStarts: [at("10:00")],
    });
    await insertBooking(h.db, {
      linkId: made.link.id,
      hostId: made.host.id,
      typeId: meeting,
      dueAt: new Date(at("10:00")),
    });
    expect(await made.browse(day("2050-01-01"), day("2050-01-08"))).toBe(
      ERROR_IDS.SCHED_LINK_CLOSED,
    );
    expect(made.calendar.calls).toEqual([]);
  });
});
