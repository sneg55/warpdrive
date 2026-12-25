import { act, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type React from "react";
import { vi } from "vitest";
import { ViewerTimeZoneProvider } from "@/lib/useViewerZone";
import type { ActionResult } from "@/types/actionResult";
import type { SavedLink } from "../linkSummary";

export const DEAL_ID = "00000000-0000-4000-8000-0000000000d1";
export const PERSON_ID = "00000000-0000-4000-8000-0000000000e1";
export const SHARED_URL = `https://crm.test/book/${"s".repeat(43)}`;

type Share = (args: unknown, csrf: string) => Promise<ActionResult<{ url: string }>>;
type Create = (input: unknown, csrf: string) => Promise<ActionResult<SavedLink>>;

export const actions = {
  shareLinkAction: vi.fn<Share>(),
  createLinkAction: vi.fn<Create>(),
  updateLinkAction: vi.fn(),
};

export function heldShare(): () => Promise<void> {
  let release: (value: ActionResult<{ url: string }>) => void = () => {};
  actions.shareLinkAction.mockReturnValue(
    new Promise((resolve) => {
      release = resolve;
    }),
  );
  return () =>
    act(async () => {
      release({ ok: true, value: { url: SHARED_URL } });
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
}

export const withZone = (children: React.ReactNode) => (
  <ViewerTimeZoneProvider value="Asia/Tokyo">{children}</ViewerTimeZoneProvider>
);

export async function openMenu(): Promise<void> {
  await userEvent.click(screen.getByRole("button", { name: "Meeting scheduler" }));
  await screen.findByRole("menu");
}

export async function offerATime(meetingName: string): Promise<void> {
  const dialog = within(await screen.findByRole("dialog"));
  await userEvent.type(dialog.getByLabelText("Meeting name"), meetingName);
  await userEvent.click(dialog.getByRole("button", { name: "Next week" }));
  await userEvent.click(dialog.getAllByRole("button", { name: /, 10:00$/ })[0] as HTMLElement);
  await userEvent.click(dialog.getByRole("button", { name: "Save" }));
}
