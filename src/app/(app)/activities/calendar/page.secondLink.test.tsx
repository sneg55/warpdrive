// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import { activities } from "@/db/schema";
import { seedUser } from "@/db/testing/factories";
import { actorFor, typeId } from "@/features/scheduling/linkFixtures.test-helpers";
import { makeTestDb, type TestDb } from "@/test/db";

const harness = vi.hoisted(() => ({ db: null as unknown, actor: null as unknown }));

vi.mock("next/navigation", () => ({
  redirect: vi.fn(),
  usePathname: () => "/activities/calendar",
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ replace: vi.fn(), refresh: vi.fn() }),
}));
vi.mock("@/server/trpc/context", () => ({
  createContext: () => Promise.resolve({ actor: harness.actor, db: harness.db }),
}));
vi.mock("./FilterableCalendar", () => ({ FilterableCalendar: () => null }));
vi.mock("@/features/activities/actions", () => ({}));
vi.mock("@/features/scheduling/actions", () => ({}));
vi.mock("@/lib/trpc-client", () => ({
  trpc: {
    activities: {
      listTypes: { useQuery: () => ({ data: [] }) },
      dayLoad: { useQuery: () => ({ data: undefined }) },
    },
    scheduling: { bookingForActivity: { useQuery: () => ({ data: null, isError: false }) } },
    useUtils: () => ({}),
  },
}));

import CalendarPage from "./page";

let h: TestDb;
let ownerId: string;

beforeAll(async () => {
  Element.prototype.scrollIntoView = vi.fn();
  h = await makeTestDb();
  harness.db = h.db;
  ownerId = (await seedUser(h.db)).id;
  harness.actor = actorFor(ownerId, []);
}, 60_000);
afterEach(cleanup);
afterAll(async () => {
  await h.close();
});

async function pageFor(subject: string) {
  const [row] = await h.db
    .insert(activities)
    .values({ typeId: await typeId(h.db), subject, ownerId, assigneeId: ownerId })
    .returning();
  return CalendarPage({ searchParams: Promise.resolve({ activity: row?.id }) });
}

it("shows the second activity when its link is followed while the first is open", async () => {
  const { rerender } = render(await pageFor("Intro call with Jane Doe"));
  expect(screen.getByLabelText("Subject")).toHaveValue("Intro call with Jane Doe");

  rerender(await pageFor("Demo with Sam Lee"));

  expect(screen.getByLabelText("Subject")).toHaveValue("Demo with Sam Lee");
});
