// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ViewerTimeZoneProvider } from "@/lib/useViewerZone";
import type { ActionResult } from "@/types/actionResult";
import type { SavedLink } from "../linkSummary";
import {
  BOOKING_URL,
  LINK_ID,
  pickOption,
  press,
  resetServer,
  retype,
  server,
  stubBrowserApis,
} from "./schedulerTestKit";

const actions = vi.hoisted(() => ({
  createLinkAction: vi.fn(),
  updateLinkAction: vi.fn<(args: unknown, csrf: string) => Promise<ActionResult<SavedLink>>>(),
}));
vi.mock("../actions", () => actions);
vi.mock("@/utils/csrfCookie", () => ({ readCsrfToken: () => "csrf" }));
vi.mock("next/navigation", () => ({ unstable_isUnrecognizedActionError: () => false }));
vi.mock("@/lib/trpc-client", async () => (await import("./schedulerTestKit")).trpcMock);

import { LinkEditorDialog } from "./LinkEditorDialog";
import { storedLink } from "./storedLinkKit";

const saved = { id: LINK_ID, name: "Demo", url: BOOKING_URL };
const onSaved = vi.fn();

beforeEach(() => {
  resetServer();
  stubBrowserApis();
  actions.updateLinkAction.mockResolvedValue({ ok: true, value: saved });
});
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

const editor = () => (
  <ViewerTimeZoneProvider value="Asia/Tokyo">
    <LinkEditorDialog mode={{ type: "edit", id: LINK_ID }} onClose={vi.fn()} onSaved={onSaved} />
  </ViewerTimeZoneProvider>
);

it("shows the stored values and sends the change", async () => {
  server.answers.link = { data: storedLink({ footer: "Bye" }) };
  render(editor());
  expect(server.asked).toHaveBeenCalledWith("link", { id: LINK_ID });
  expect(screen.getByLabelText("Footer")).toHaveValue("Bye");
  await retype("Meeting name", "Demo");
  await press("Save");
  await waitFor(() => expect(onSaved).toHaveBeenCalledWith(saved));
  expect(actions.updateLinkAction).toHaveBeenCalledWith(
    { id: LINK_ID, input: expect.objectContaining({ meetingName: "Demo", footer: "Bye" }) },
    "csrf",
  );
  expect(server.invalidate.link).toHaveBeenCalled();
});

it("asks for busy times without the link's own booking", () => {
  const offeredStarts = ["2030-01-09T01:00:00.000Z"];
  server.answers.link = {
    data: storedLink({ kind: "specific", weeklyHours: null, offeredStarts }),
  };
  render(editor());
  expect(server.asked).toHaveBeenCalledWith(
    "ownerBusy",
    expect.objectContaining({ linkId: LINK_ID }),
  );
});

it("asks for another type at once when the stored one is archived", async () => {
  server.answers.link = { data: storedLink({ activityTypeArchived: true }) };
  render(editor());
  expect(screen.getByRole("combobox", { name: "Activity type" })).toHaveAccessibleDescription(
    "This activity type was archived. Choose another one.",
  );
  await press("Save");
  expect(actions.updateLinkAction).not.toHaveBeenCalled();
  await pickOption("Activity type", "Meeting");
  await press("Save");
  await waitFor(() => expect(onSaved).toHaveBeenCalled());
});

it("ties the date and zone messages to their controls", async () => {
  const wrong = { openFrom: "2030-02-02", openUntil: "2030-02-01", timeZone: "Mars/Olympus" };
  server.answers.link = { data: storedLink(wrong) };
  render(editor());
  for (const name of ["Open from", "Open until", "Time zone"]) {
    expect(screen.getByRole("button", { name })).not.toBeInvalid();
  }
  const scrollIntoView = vi.spyOn(Element.prototype, "scrollIntoView");
  await press("Save");

  const until = screen.getByRole("button", { name: "Open until" });
  expect(until).toBeInvalid();
  expect(until).toHaveAccessibleDescription("This is before the first open day.");
  const zone = screen.getByRole("button", { name: "Time zone" });
  expect(zone).toBeInvalid();
  expect(zone).toHaveAccessibleDescription("Choose a time zone.");
  expect(zone).toHaveFocus();
  expect(scrollIntoView.mock.contexts).toContain(screen.getByText("Choose a time zone."));
  expect(screen.getByRole("button", { name: "Open from" })).not.toBeInvalid();
});

it("says when the link is gone, or could not be loaded", async () => {
  server.answers.link = { isError: true, error: { message: "E_SCHED_002" } };
  const { unmount } = render(editor());
  expect(screen.getByText("This link was deleted.")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Try again" })).not.toBeInTheDocument();
  unmount();

  server.answers.link = { isError: true, error: { message: "Failed to fetch" } };
  render(editor());
  expect(screen.getByText("The editor could not be loaded.")).toBeInTheDocument();
  await press("Try again");
  expect(server.refetch).toHaveBeenCalled();
});

it("keeps what was typed when a later refresh fails", async () => {
  const data = storedLink();
  server.answers.link = { data };
  const { rerender } = render(editor());
  await retype("Meeting name", "Demo");
  server.answers.link = { data, isError: true, error: { message: "E_SCHED_002" } };
  server.answers.listTypes = { ...server.answers.listTypes, isError: true };
  rerender(editor());
  expect(screen.getByLabelText("Meeting name")).toHaveValue("Demo");
});

it("shows whether the link asks for an email code, and saves the change", async () => {
  server.answers.link = { data: storedLink({ requiresEmailCode: true }) };
  render(editor());
  const toggle = screen.getByRole("switch", { name: "Ask for an email code" });
  expect(toggle).toBeChecked();
  await userEvent.click(toggle);
  await press("Save");
  await waitFor(() => expect(onSaved).toHaveBeenCalled());
  expect(actions.updateLinkAction).toHaveBeenCalledWith(
    { id: LINK_ID, input: expect.objectContaining({ requiresEmailCode: false }) },
    "csrf",
  );
});
