// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ActionResult } from "@/types/actionResult";
import type { LinkListItem } from "../linkSummary";
import {
  BOOKING_URL,
  choose,
  LINK_ID,
  linkItem,
  press,
  resetServer,
  server,
  specificItem,
  stubBrowserApis,
} from "./schedulerTestKit";

const { deleteLinkAction, toastError } = vi.hoisted(() => ({
  deleteLinkAction:
    vi.fn<(args: { id: string }, csrf: string) => Promise<ActionResult<{ id: string }>>>(),
  toastError: vi.fn(),
}));
vi.mock("../actions", () => ({ deleteLinkAction }));
vi.mock("sonner", () => ({ toast: { error: toastError } }));
vi.mock("@/utils/csrfCookie", () => ({ readCsrfToken: () => "csrf" }));
vi.mock("next/navigation", () => ({ unstable_isUnrecognizedActionError: () => false }));
vi.mock("@/lib/trpc-client", async () => (await import("./schedulerTestKit")).trpcMock);

import { LinkRow } from "./LinkRow";

const onEdit = vi.fn();
const onDeleted = vi.fn();

beforeEach(() => {
  resetServer();
  stubBrowserApis();
  deleteLinkAction.mockResolvedValue({ ok: true, value: { id: LINK_ID } });
});
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

function renderRow(link: LinkListItem) {
  return render(
    <ul>
      <LinkRow link={link} zone="Asia/Tokyo" onEdit={onEdit} onDeleted={onDeleted} />
    </ul>,
  );
}
const copyButton = () => screen.queryByRole("button", { name: /^Copy link/ });

describe("LinkRow", () => {
  it("shows a general link's name, length, hours and video choice", () => {
    renderRow(linkItem());
    for (const text of ["Intro call", "30 min", "Mon to Fri 09:00-17:00", "Google Meet"]) {
      expect(screen.getByText(text)).toBeInTheDocument();
    }
    expect(copyButton()).toBeInTheDocument();
  });

  it("names the link's zone beside its hours only when the viewer's is another", () => {
    const { unmount } = renderRow(linkItem({ timeZone: "America/New_York" }));
    expect(screen.getByText("Mon to Fri 09:00-17:00").parentElement).toHaveTextContent(
      "Mon to Fri 09:00-17:00 America/New York",
    );
    unmount();
    renderRow(linkItem({ timeZone: "Asia/Tokyo" }));
    expect(screen.queryByText(/Tokyo/)).not.toBeInTheDocument();
  });

  it("does not take an old name of the viewer's zone for another zone", () => {
    render(
      <ul>
        <LinkRow
          link={linkItem({ timeZone: "Europe/Kyiv" })}
          zone="Europe/Kiev"
          onEdit={onEdit}
          onDeleted={onDeleted}
        />
      </ul>,
    );
    expect(screen.queryByText(/Kyiv/)).not.toBeInTheDocument();
  });

  it.each([
    [{ openCount: 3 }, "Open", "3 times left", true],
    [{ openCount: 1 }, "Open", "1 time left", true],
    [{ openCount: 0 }, "No times left", null, false],
    [
      { openCount: 2, bookedFor: "2030-01-08T01:00:00.000Z" },
      "Booked",
      "Tue 8 Jan 2030, 10:00",
      false,
    ],
  ] as const)("shows %j as %s", (patch, status, detail, copyable) => {
    renderRow(specificItem(patch));
    expect(screen.getByText(status)).toBeInTheDocument();
    if (detail !== null) expect(screen.getByText(detail)).toBeInTheDocument();
    expect(copyButton() !== null).toBe(copyable);
  });

  it("copies the URL inside the click and confirms in place", async () => {
    const user = userEvent.setup();
    const writeText = vi.spyOn(navigator.clipboard, "writeText");
    renderRow(linkItem());
    await user.click(screen.getByRole("button", { name: "Copy link for Intro call" }));
    expect(writeText).toHaveBeenCalledWith(BOOKING_URL);
    expect(screen.getByRole("button", { name: "Copied for Intro call" })).toBeInTheDocument();
  });

  it("offers the URL to copy by hand when the browser refuses", async () => {
    const user = userEvent.setup();
    vi.spyOn(navigator.clipboard, "writeText").mockRejectedValue(new Error("no"));
    renderRow(linkItem());
    await user.click(screen.getByRole("button", { name: "Copy link for Intro call" }));
    expect(screen.getByRole("button", { name: "Copy failed for Intro call" })).toBeInTheDocument();
    expect(toastError).toHaveBeenCalledWith(
      expect.stringContaining("copy it manually"),
      expect.objectContaining({ description: BOOKING_URL }),
    );
  });

  it("previews in a new tab with a full page load, kept out of recordings", async () => {
    renderRow(linkItem());
    await press("More actions for Intro call");
    const preview = await screen.findByRole("menuitem", { name: "Preview" });
    expect(preview.tagName).toBe("A");
    expect(preview).toHaveAttribute("href", BOOKING_URL);
    expect(preview).toHaveAttribute("target", "_blank");
    expect(preview).toHaveAttribute("rel", "noreferrer");
    expect(preview).toHaveClass("ph-block-email");
  });

  it("opens the editor", async () => {
    renderRow(linkItem());
    await choose("More actions for Intro call", "Edit");
    expect(onEdit).toHaveBeenCalled();
  });

  it("asks before deleting, then refreshes the list", async () => {
    renderRow(linkItem());
    await choose("More actions for Intro call", "Delete");
    expect(screen.getByRole("alertdialog", { name: "Delete this link?" })).toHaveTextContent(
      "People who have it can no longer book. Meetings already booked stay.",
    );
    expect(deleteLinkAction).not.toHaveBeenCalled();
    await press("Cancel");
    expect(deleteLinkAction).not.toHaveBeenCalled();

    await choose("More actions for Intro call", "Delete");
    await press("Delete");
    await waitFor(() => expect(onDeleted).toHaveBeenCalled());
    expect(deleteLinkAction).toHaveBeenCalledWith({ id: LINK_ID }, "csrf");
    expect(server.invalidate.links).toHaveBeenCalled();
  });

  it("shows why a delete failed and keeps the row", async () => {
    deleteLinkAction.mockResolvedValue({ ok: false, error: { id: "E_DB_003" } });
    renderRow(linkItem());
    await choose("More actions for Intro call", "Delete");
    await press("Delete");
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "The link could not be deleted (E_DB_003)",
    );
    expect(screen.getByText("Intro call")).toBeInTheDocument();
    expect(onDeleted).not.toHaveBeenCalled();
  });
});
