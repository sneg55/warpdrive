// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ERROR_IDS } from "@/constants/errorIds";
import type { SetupStep } from "@/constants/setup";
import type { MockVoidActionResult } from "@/test/actionResult";

const report = vi.hoisted(() => vi.fn());
const refresh = vi.hoisted(() => vi.fn());
const router = vi.hoisted(() => ({ refresh }));
const actions = vi.hoisted(() => ({
  markSetupStepAction:
    vi.fn<
      (input: { step: SetupStep; done: boolean }, csrf: string) => Promise<MockVoidActionResult>
    >(),
  hideSetupAction: vi.fn<(csrf: string) => Promise<MockVoidActionResult>>(),
}));
vi.mock("@/components/shell/ActionErrorProvider", () => ({ useActionError: () => report }));
vi.mock("next/navigation", () => ({
  useRouter: () => router,
  unstable_isUnrecognizedActionError: () => false,
}));
vi.mock("@/utils/csrfCookie", () => ({ readCsrfToken: () => "csrf" }));
vi.mock("../actions", () => actions);

import type { MailboxStep } from "../mailboxStep";
import type { SetupState } from "../setupState";
import { SetupChecklist } from "./SetupChecklist";

const NEW: SetupState = {
  steps: { currency: "open", stages: "open", team: "open", data: "open" },
  files: [
    { target: "organization", status: "imported" },
    { target: "person", status: "partial" },
    { target: "lead", status: "missing" },
    { target: "deal", status: "missing" },
    { target: "activity", status: "missing" },
    { target: "note", status: "missing" },
  ],
  hasTeammates: false,
  done: 0,
  finished: false,
  hidden: false,
};

function show(over: Partial<SetupState> = {}, mailbox: MailboxStep = "open"): void {
  render(<SetupChecklist state={{ ...NEW, ...over }} currency="EUR" mailbox={mailbox} />);
}
const row = (text: string) => within(screen.getByText(text).closest("li") as HTMLElement);
const href = (name: string) => screen.getByRole("link", { name }).getAttribute("href");

beforeEach(() => {
  actions.markSetupStepAction.mockResolvedValue({ ok: true });
  actions.hideSetupAction.mockResolvedValue({ ok: true });
});
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

describe("the rows", () => {
  it("lists the four steps and links each one to its page", () => {
    show({ steps: { ...NEW.steps, currency: "marked" }, done: 1 });
    expect(screen.getByText("1 of 4 done")).toBeInTheDocument();
    expect(screen.getByText("EUR, set by BASE_CURRENCY")).toBeInTheDocument();
    expect(row("Check your currency").getByText("Done")).toBeInTheDocument();
    expect(href("Open pipelines")).toBe("/settings/company/pipelines");
    expect(href("Invite people")).toBe("/settings/users");
    expect(href("Import a CSV")).toBe("/settings/import/new?source=csv&target=organization");
    expect(href("Connect")).toBe("/settings/email-sync");
  });

  it("lists the Pipedrive files in order, each opening its own record type", () => {
    show();
    const files = screen.getAllByText(/^\d\. /).map((el) => el.textContent);
    expect(files).toEqual([
      "1. Organizations",
      "2. People",
      "3. Leads",
      "4. Deals",
      "5. Activities",
      "6. Notes",
    ]);
    const to = (target: string) => `/settings/import/new?source=pipedrive&target=${target}`;
    expect(row("1. Organizations").queryByRole("link")).not.toBeInTheDocument();
    expect(row("1. Organizations").getByText("Done")).toBeInTheDocument();
    expect(row("2. People").getByText("Some rows failed")).toBeInTheDocument();
    expect(href("Import again: People")).toBe(to("person"));
    expect(href("Import: Leads")).toBe(to("lead"));
    expect(href("Import: Deals")).toBe(to("deal"));
    expect(href("Import: Activities")).toBe(to("activity"));
    expect(href("Import: Notes")).toBe(to("note"));
  });

  it("warns about owners above the files until somebody else is invited, without blocking", () => {
    show();
    expect(screen.getByRole("note")).toHaveTextContent(/will be assigned to you/);
    expect(href("Import: Leads")).not.toBeNull();
    cleanup();
    show({ hasTeammates: true });
    expect(screen.queryByRole("note")).not.toBeInTheDocument();
  });

  it("ticks the optional mailbox, and leaves it out when no provider is configured", () => {
    show({}, "connected");
    expect(row("Connect your mailbox").getByText("Done")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Connect" })).not.toBeInTheDocument();
    cleanup();
    show({}, "unavailable");
    expect(screen.queryByText("Optional")).not.toBeInTheDocument();
  });
});

describe("saving", () => {
  it("marks a step, and takes back only a step that was marked by hand", async () => {
    show({ steps: { currency: "marked", stages: "open", team: "automatic", data: "open" } });
    expect(screen.queryByRole("button", { name: /Invite your team/ })).not.toBeInTheDocument();
    refresh.mockClear();
    fireEvent.click(screen.getByRole("button", { name: "Undo: Check your currency" }));
    await waitFor(() => expect(refresh).toHaveBeenCalledOnce());
    expect(actions.markSetupStepAction).toHaveBeenCalledWith(
      { step: "currency", done: false },
      "csrf",
    );
    fireEvent.click(screen.getByRole("button", { name: "Mark as done: Bring in your data" }));
    await waitFor(() => expect(refresh).toHaveBeenCalledTimes(2));
    expect(actions.markSetupStepAction).toHaveBeenLastCalledWith(
      { step: "data", done: true },
      "csrf",
    );
  });

  it("reports a refusal instead of refreshing", async () => {
    show();
    refresh.mockClear();
    actions.hideSetupAction.mockResolvedValue({ ok: false, error: { id: "E_PERM_001" } });
    fireEvent.click(screen.getByRole("button", { name: "Hide" }));
    await waitFor(() => expect(report).toHaveBeenCalledWith({ id: "E_PERM_001" }));
    expect(refresh).not.toHaveBeenCalled();
  });

  it("reports a request that never got an answer, and leaves the buttons usable", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    show();
    actions.markSetupStepAction.mockRejectedValue(new TypeError("Failed to fetch"));
    fireEvent.click(screen.getByRole("button", { name: "Mark as done: Check your currency" }));
    await waitFor(() =>
      expect(report).toHaveBeenCalledWith({ id: ERROR_IDS.UI_ACTION_UNCONFIRMED }),
    );
    expect(screen.getByRole("button", { name: "Hide" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Mark as done: Check your currency" })).toBeEnabled();
  });

  it("refreshes on opening, so the sidebar count follows an import made since", () => {
    show();
    expect(refresh).toHaveBeenCalledOnce();
  });
});

describe("closed setup", () => {
  it("says it is finished and offers nothing to mark or hide", () => {
    show({ finished: true, done: 3 });
    expect(screen.getByText(/^Setup is finished/)).toBeInTheDocument();
    expect(screen.queryByText("3 of 4 done")).not.toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("says it is hidden and still lets steps be marked", () => {
    show({ hidden: true });
    expect(screen.getByText(/^Setup is hidden/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Hide" })).not.toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /^Mark as done/ })).toHaveLength(4);
  });
});
