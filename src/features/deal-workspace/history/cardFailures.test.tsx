// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type React from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ActionErrorProvider } from "@/components/shell/ActionErrorProvider";
import { ERROR_IDS } from "@/constants/errorIds";
import type { CalendarActivity } from "@/features/activities/calendar";
import { DealActionErrorProvider } from "../DealActionErrorProvider";
import { ActivityCard } from "./ActivityCard";
import { NoteCard } from "./NoteCard";

const act = vi.hoisted(() => vi.fn<() => Promise<unknown>>());

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn() }),
  unstable_isUnrecognizedActionError: () => false,
}));
vi.mock("@/features/activities/actions", () => ({
  completeActivityAction: act,
  deleteActivityAction: act,
}));
vi.mock("@/features/collaboration/actions", () => ({
  deleteNoteAction: act,
  togglePinAction: act,
  updateNoteAction: act,
}));
vi.mock("@/utils/csrfCookie", () => ({ readCsrfToken: () => "csrf" }));
vi.mock("@/lib/trpc-client", () => ({
  trpc: {
    useUtils: () => ({
      activities: {
        listForEntity: { setData: vi.fn(), invalidate: vi.fn() },
        dayLoad: { invalidate: () => Promise.resolve() },
        listRows: { invalidate: () => Promise.resolve() },
      },
    }),
  },
}));

beforeAll(() => {
  Element.prototype.scrollIntoView = vi.fn();
  Element.prototype.hasPointerCapture = vi.fn(() => false);
  Element.prototype.releasePointerCapture = vi.fn();
});
beforeEach(() => {
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
});
afterEach(cleanup);

const AT = new Date("2026-07-02T10:00:00Z");
const ACTIVITY: CalendarActivity = {
  id: "a1",
  subject: "Discovery call",
  dueAt: AT,
  allDay: false,
  durationMinutes: null,
  typeKey: "call",
  done: false,
  dealId: null,
  personId: "p1",
  orgId: null,
  overdue: false,
  ownerName: "Nick",
};

function ContactOrLeadPage({ children }: { children: React.ReactNode }): React.ReactNode {
  return <ActionErrorProvider>{children}</ActionErrorProvider>;
}

function DealPage({ children }: { children: React.ReactNode }): React.ReactNode {
  return (
    <ActionErrorProvider>
      <DealActionErrorProvider>{children}</DealActionErrorProvider>
    </ActionErrorProvider>
  );
}

const lost = () => Promise.reject(new TypeError("connection lost"));
const refused = (id: string) => () => Promise.resolve({ ok: false, error: { id } });

async function confirmDelete(dialogRole: "alertdialog" | "dialog"): Promise<void> {
  await userEvent.click(screen.getByRole("button", { name: "More actions" }));
  await userEvent.click(screen.getByRole("menuitem", { name: "Delete" }));
  const confirm = await screen.findByRole(dialogRole);
  await userEvent.click(within(confirm).getByRole("button", { name: "Delete" }));
}

const complete = () => userEvent.click(screen.getByRole("checkbox", { name: "Mark as done" }));
const remove = () => confirmDelete("alertdialog");

describe.each([
  ["a contact or lead page", ContactOrLeadPage],
  ["the deal page", DealPage],
])("an activity card on %s", (_name, Page) => {
  it.each([
    [
      "an unconfirmed delete",
      lost,
      remove,
      "We could not confirm whether the activity was deleted. It may or may not be gone",
    ],
    [
      "a refused delete",
      refused(ERROR_IDS.ACTIVITY_NOT_FOUND),
      remove,
      "Could not delete activity (E_ACTIVITY_001)",
    ],
    [
      "an unconfirmed completion",
      lost,
      complete,
      "We could not confirm the activity was updated. Check whether it is done",
    ],
    [
      "a refused completion",
      refused(ERROR_IDS.ACTIVITY_NOT_FOUND),
      complete,
      "Could not update activity (E_ACTIVITY_001)",
    ],
    ["an expired session", refused(ERROR_IDS.AUTH_SESSION_DEAD), complete, "Please sign in again"],
  ])("says so after %s", async (_what, answer, action, text) => {
    act.mockImplementation(answer);
    render(
      <Page>
        <ActivityCard activity={ACTIVITY} at={AT} />
      </Page>,
    );

    await action();

    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent(text);
    expect(dialog).not.toHaveTextContent("Something went wrong");
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
  });

  it("does not claim an unconfirmed delete failed", async () => {
    act.mockImplementation(lost);
    render(
      <Page>
        <ActivityCard activity={ACTIVITY} at={AT} />
      </Page>,
    );

    await remove();

    const dialog = await screen.findByRole("dialog", { name: "We could not confirm that change" });
    expect(dialog).toBeInTheDocument();
  });
});

it("reports a refused note delete on a contact or lead page", async () => {
  act.mockImplementation(refused(ERROR_IDS.UI_ERROR_UNIDENTIFIED));
  render(
    <ContactOrLeadPage>
      <NoteCard id="n1" body="Called" at={AT} actorName="Nick" pinned={false} />
    </ContactOrLeadPage>,
  );

  await confirmDelete("dialog");

  expect(
    await screen.findByRole("dialog", { name: "Couldn't complete that action" }),
  ).toBeInTheDocument();
});
