import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { activities, userPreferences } from "@/db/schema";
import { seedUser } from "@/db/testing/factories";
import { actorFor, typeId } from "@/features/scheduling/linkFixtures.test-helpers";
import { makeTestDb, type TestDb } from "@/test/db";

const harness = vi.hoisted(() => ({
  db: null as unknown,
  actor: null as unknown,
  calendar: vi.fn<(props: object) => void>(),
  dialog: vi.fn<(props: object) => void>(),
  browserToday: vi.fn<(props: { dayIsos: string[] }) => void>(),
}));

vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("@/server/trpc/context", () => ({
  createContext: () => Promise.resolve({ actor: harness.actor, db: harness.db }),
}));
vi.mock("./FilterableCalendar", () => ({
  FilterableCalendar: (props: object) => {
    harness.calendar(props);
    return null;
  },
}));
vi.mock("./LinkedActivityDialog", () => ({
  LinkedActivityDialog: (props: object) => {
    harness.dialog(props);
    return null;
  },
}));
vi.mock("./BrowserTodayRedirect", () => ({
  BrowserTodayRedirect: (props: { dayIsos: string[] }) => {
    harness.browserToday(props);
    return null;
  },
}));

import CalendarPage from "./page";

let h: TestDb;
let ownerId: string;

beforeAll(async () => {
  h = await makeTestDb();
  harness.db = h.db;
  ownerId = (await seedUser(h.db)).id;
}, 60_000);
afterAll(async () => {
  await h.close();
});
beforeEach(() => {
  harness.actor = actorFor(ownerId, []);
  harness.calendar.mockReset();
  harness.dialog.mockReset();
  harness.browserToday.mockReset();
});

async function ownActivity(patch: Partial<typeof activities.$inferInsert> = {}) {
  const [row] = await h.db
    .insert(activities)
    .values({
      typeId: await typeId(h.db),
      subject: "Intro call",
      ownerId,
      assigneeId: ownerId,
      dueAt: new Date("2030-01-08T10:00:00.000Z"),
      ...patch,
    })
    .returning();
  return row?.id ?? "";
}

async function dialogFor(params: Record<string, string | string[]>) {
  renderToStaticMarkup(await CalendarPage({ searchParams: Promise.resolve(params) }));
  return harness.dialog.mock.calls.map(([props]) => props);
}

it("opens the linked activity over the calendar the other parameters ask for", async () => {
  const id = await ownActivity();

  const dialogs = await dialogFor({ activity: id, view: "month", d: "2030-01-08" });

  expect(dialogs).toEqual([
    { activity: expect.objectContaining({ id, subject: "Intro call", assigneeId: ownerId }) },
  ]);
  expect(harness.calendar).toHaveBeenCalledWith(
    expect.objectContaining({ view: "month", anchorIso: "2030-01-08" }),
  );
});

it("opens no dialog without the parameter", async () => {
  expect(await dialogFor({ view: "week" })).toEqual([]);
});

it("answers a malformed, unknown, deleted or hidden activity in the same way", async () => {
  const deleted = await ownActivity();
  await h.db.update(activities).set({ deletedAt: new Date() }).where(eq(activities.id, deleted));
  const someoneElse = (await seedUser(h.db)).id;
  const hidden = await ownActivity({ ownerId: someoneElse, assigneeId: someoneElse });

  for (const activity of ["", "nope", [deleted, hidden], randomUUID(), deleted, hidden]) {
    harness.dialog.mockReset();
    expect(await dialogFor({ activity })).toEqual([{ activity: null }]);
  }
});

describe("falling back to the browser's day", () => {
  const open = async (params: Record<string, string>) =>
    renderToStaticMarkup(await CalendarPage({ searchParams: Promise.resolve(params) }));

  it("is on for a user without a profile timezone when the URL has no day", async () => {
    await open({ view: "week" });
    expect(harness.browserToday.mock.calls[0]?.[0].dayIsos).toHaveLength(7);
  });

  it("is off when the URL has a day", async () => {
    await open({ d: "2030-01-08" });
    expect(harness.browserToday).not.toHaveBeenCalled();
  });

  it("is off for a user with a profile timezone", async () => {
    const user = await seedUser(h.db);
    await h.db.insert(userPreferences).values({ userId: user.id, timezone: "America/New_York" });
    harness.actor = actorFor(user.id, []);
    await open({});
    expect(harness.browserToday).not.toHaveBeenCalled();
  });
});
