// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ActionResult } from "@/types/actionResult";
import { press } from "./schedulerTestKit";

const { connectCalendarStartAction, leaveFor } = vi.hoisted(() => ({
  connectCalendarStartAction: vi.fn<(csrf: string) => Promise<ActionResult<{ url: string }>>>(),
  leaveFor: vi.fn(),
}));
vi.mock("../actions", () => ({ connectCalendarStartAction }));
vi.mock("./leaveFor", () => ({ leaveFor }));
vi.mock("@/utils/csrfCookie", () => ({ readCsrfToken: () => "csrf" }));
vi.mock("next/navigation", () => ({ unstable_isUnrecognizedActionError: () => false }));

import { ConnectCard, ProblemBanner } from "./ConnectCard";

const CONSENT = "https://accounts.google.com/o/oauth2/v2/auth?x=1";

beforeEach(() => {
  connectCalendarStartAction.mockResolvedValue({ ok: true, value: { url: CONSENT } });
});
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

const button = (name = "Connect Google Calendar") => screen.queryByRole("button", { name });

describe("ConnectCard", () => {
  it("asks for permission and sends the browser to Google", async () => {
    render(<ConnectCard status={{ state: "needs_permission", problem: null }} />);
    expect(
      screen.getByText(
        "Connect Google Calendar so invitees only see times you're free. Google will ask for permission again.",
      ),
    ).toBeInTheDocument();
    await press("Connect Google Calendar");
    await waitFor(() => expect(leaveFor).toHaveBeenCalledWith(CONSENT));
    expect(connectCalendarStartAction).toHaveBeenCalledWith("csrf");
    expect(button("Opening Google")).toBeDisabled();
  });

  it("shows why Google could not be opened and lets the user try again", async () => {
    connectCalendarStartAction.mockResolvedValue({ ok: false, error: { id: "E_GMAIL_030" } });
    render(<ConnectCard status={{ state: "needs_permission", problem: null }} />);
    await press("Connect Google Calendar");
    expect(await screen.findByRole("alert")).toHaveTextContent("Google isn't set up");
    expect(leaveFor).not.toHaveBeenCalled();
    expect(button()).toBeEnabled();
  });

  it.each([
    ["no_mailbox", "Connect your Gmail account first.", true],
    ["imap", "The scheduler works with Google Calendar, and your mailbox is IMAP.", false],
    ["google_not_configured", "Google isn't set up on this server. Ask your administrator.", false],
  ] as const)("explains %s without a connect button", (reason, text, linked) => {
    render(<ConnectCard status={{ state: "needs_gmail", reason, problem: null }} />);
    expect(screen.getByText(text)).toBeInTheDocument();
    expect(button()).not.toBeInTheDocument();
    const links = screen.queryAllByRole("link").map((link) => link.getAttribute("href"));
    expect(links).toEqual(linked ? ["/settings/email-sync"] : []);
  });
});

describe("ProblemBanner", () => {
  it.each([
    ["E_SCHED_012", /API is not turned on/, null],
    ["E_SCHED_011", /Google refused access/, "Connect Google Calendar"],
    ["E_GMAIL_002", /no longer lets Warpdrive use your account/, "Reconnect Gmail"],
    ["E_SCHED_013", /not answering/, null],
    ["E_DB_001", /could not be read \(E_DB_001\)/, null],
  ] as const)("says what %s means and offers the way out", (id, text, action) => {
    render(<ProblemBanner problem={id} />);
    expect(screen.getByRole("alert")).toHaveTextContent(text);
    const offered = [...screen.queryAllByRole("button"), ...screen.queryAllByRole("link")];
    expect(offered.map((control) => control.textContent)).toEqual(action === null ? [] : [action]);
  });

  it("reconnects a revoked account in Email sync, where the mailbox lives", () => {
    render(<ProblemBanner problem="E_GMAIL_002" />);
    expect(screen.getByRole("link")).toHaveAttribute("href", "/settings/email-sync");
  });
});
