// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ViewerTimeZoneProvider } from "@/lib/useViewerZone";
import type { ActionResult } from "@/types/actionResult";
import type { SavedLink } from "../linkSummary";
import {
  BOOKING_URL,
  CALL_TYPE,
  LINK_ID,
  MEETING_TYPE,
  pickOption,
  press,
  resetServer,
  retype,
  server,
  stubBrowserApis,
} from "./schedulerTestKit";

const actions = vi.hoisted(() => ({
  createLinkAction: vi.fn<(input: unknown, csrf: string) => Promise<ActionResult<SavedLink>>>(),
  updateLinkAction: vi.fn(),
}));
vi.mock("../actions", () => actions);
vi.mock("@/utils/csrfCookie", () => ({ readCsrfToken: () => "csrf" }));
vi.mock("next/navigation", () => ({ unstable_isUnrecognizedActionError: () => false }));
vi.mock("@/lib/trpc-client", async () => (await import("./schedulerTestKit")).trpcMock);

import { LinkEditorDialog, type LinkEditorMode } from "./LinkEditorDialog";

const saved = { id: LINK_ID, name: "Intro call", url: BOOKING_URL };
const onClose = vi.fn();
const onSaved = vi.fn();

beforeEach(() => {
  resetServer();
  stubBrowserApis();
  actions.createLinkAction.mockResolvedValue({ ok: true, value: saved });
});
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

function open(mode: LinkEditorMode) {
  return render(
    <ViewerTimeZoneProvider value="Asia/Tokyo">
      <LinkEditorDialog mode={mode} onClose={onClose} onSaved={onSaved} />
    </ViewerTimeZoneProvider>,
  );
}
const createGeneral = () => open({ type: "create", kind: "general" });

describe("LinkEditorDialog, a new link", () => {
  it("saves the spec's defaults, refreshes the lists and hands over the link", async () => {
    createGeneral();
    await retype("Meeting name", "Intro call");
    await press("Save");

    await waitFor(() => expect(onSaved).toHaveBeenCalledWith(saved));
    expect(onClose).toHaveBeenCalled();
    expect(server.invalidate.links).toHaveBeenCalled();
    const nineToFive = [{ startMinute: 540, endMinute: 1020 }];
    expect(actions.createLinkAction).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: "general",
        durationMinutes: 30,
        videoMode: "google_meet",
        companyName: "Acme",
        activityTypeId: MEETING_TYPE,
        timeZone: "Asia/Tokyo",
        weeklyHours: {
          1: nineToFive,
          2: nineToFive,
          3: nineToFive,
          4: nineToFive,
          5: nineToFive,
          6: [],
          7: [],
        },
        bufferBeforeMinutes: 0,
        bufferAfterMinutes: 0,
        minimumNoticeMinutes: 240,
        daysAhead: 60,
      }),
      "csrf",
    );
  });

  it("starts at the meeting name", () => {
    createGeneral();
    expect(screen.getByLabelText("Meeting name")).toHaveFocus();
  });

  it("asks for a type when Meeting is not active", async () => {
    server.answers.listTypes = { data: [{ id: CALL_TYPE, key: "call", name: "Call" }] };
    createGeneral();
    await retype("Meeting name", "Intro call");
    await press("Save");
    expect(screen.getByRole("combobox", { name: "Activity type" })).toHaveAccessibleDescription(
      "Choose an activity type.",
    );
    expect(actions.createLinkAction).not.toHaveBeenCalled();

    await pickOption("Activity type", "Call");
    await press("Save");
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
  });

  it("puts each message by its field and goes to the first", async () => {
    createGeneral();
    await retype("Duration (minutes)", "0");
    await pickOption("Video call", "Your own link");
    await retype("Video call link", "zoom.us/j/1");
    await retype("Friday to", "08:00");
    expect(screen.queryByText("Enter a meeting name.")).not.toBeInTheDocument();
    await press("Save");

    expect(screen.getByLabelText("Meeting name")).toHaveAccessibleDescription(
      "Enter a meeting name.",
    );
    expect(screen.getByLabelText("Duration (minutes)")).toHaveAccessibleDescription(
      "Enter whole minutes from 5 to 480.",
    );
    expect(screen.getByLabelText("Video call link")).toHaveAccessibleDescription(
      /Enter a link that starts with https/,
    );
    expect(screen.getByLabelText("Friday from")).toHaveFocus();
    expect(screen.getByText("Check the marked fields.")).toBeInTheDocument();
    expect(actions.createLinkAction).not.toHaveBeenCalled();
  });

  it("shows a refusal and keeps what was typed", async () => {
    actions.createLinkAction.mockResolvedValueOnce({ ok: false, error: { id: "E_SCHED_010" } });
    createGeneral();
    await retype("Meeting name", "Intro call");
    await press("Save");
    expect(await screen.findByRole("alert")).toHaveTextContent(/Connect Google Calendar on/);
    expect(screen.getByLabelText("Meeting name")).toHaveValue("Intro call");

    actions.createLinkAction.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await press("Save");
    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent(/could not confirm the link was saved/),
    );
    expect(onSaved).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Save" })).toBeEnabled();
  });

  it("sends one request for two quick clicks", async () => {
    actions.createLinkAction.mockReturnValue(new Promise(() => {}));
    createGeneral();
    await retype("Meeting name", "Intro call");
    await userEvent.dblClick(screen.getByRole("button", { name: "Save" }));
    expect(actions.createLinkAction).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "Saving" })).toBeDisabled();
  });

  it("opens on the week grid for specific times", async () => {
    open({ type: "create", kind: "specific" });
    expect(screen.getByText("Times in Asia/Tokyo")).toBeInTheDocument();
    expect(screen.queryByText("Weekly hours")).not.toBeInTheDocument();
    await retype("Meeting name", "Pricing review");
    await press("Save");
    expect(screen.getByText("Choose at least one time.")).toBeInTheDocument();
  });
});
