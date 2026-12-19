// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SETTINGS_STRINGS } from "@/constants/settingsStrings";
import { ViewerTimeZoneProvider } from "@/lib/useViewerZone";

const createResult = vi.hoisted(() => ({
  value: {
    ok: true as const,
    value: {
      id: "t1",
      token: "wd_AAAAAAAAAAAA_secret",
      tokenId: "AAAAAAAAAAAA",
      name: "Contact form",
      scopes: ["read", "write"],
    },
  },
}));
const revokeResult = vi.hoisted(() => ({ value: { ok: true as const, value: null } }));

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/utils/csrfCookie", () => ({ readCsrfToken: () => "csrf" }));
vi.mock("@/features/api/actions", () => ({
  createApiTokenAction: vi.fn(() => Promise.resolve(createResult.value)),
  revokeApiTokenAction: vi.fn(() => Promise.resolve(revokeResult.value)),
}));

import { createApiTokenAction, revokeApiTokenAction } from "@/features/api/actions";
import { ApiTokensCard } from "./ApiTokensCard";

afterEach(cleanup);

const EMPTY = SETTINGS_STRINGS.apiTokensEmpty;

const TOKENS = [
  {
    id: "11111111-1111-4111-8111-111111111111",
    name: "Contact form",
    scopes: ["read", "write"],
    createdAtIso: "2026-01-01T00:00:00.000Z",
    lastUsedAtIso: null,
  },
];

const TIMED_TOKENS = [
  {
    id: "22222222-2222-4222-8222-222222222222",
    name: "Timed token",
    scopes: ["read"],
    createdAtIso: "2026-01-01T00:00:00.000Z",
    lastUsedAtIso: "2026-07-01T10:00:00.000Z",
  },
];

describe("ApiTokensCard", () => {
  it("shows an empty state when there are no tokens", () => {
    render(<ApiTokensCard tokens={[]} />);
    expect(screen.getByRole("heading", { name: SETTINGS_STRINGS.apiTokensList })).not.toBeNull();
    expect(screen.getByText(EMPTY)).not.toBeNull();
  });

  it("drops a token that was revoked elsewhere once the refreshed list arrives", () => {
    const { rerender } = render(<ApiTokensCard tokens={TOKENS} />);
    rerender(<ApiTokensCard tokens={[]} />);
    expect(screen.getByText(EMPTY)).not.toBeNull();
  });

  it("shows a refreshed last-used state for a token", () => {
    const { rerender } = render(<ApiTokensCard tokens={TOKENS} />);
    expect(screen.getByText(SETTINGS_STRINGS.apiTokensNeverUsed)).not.toBeNull();
    rerender(
      <ApiTokensCard
        tokens={[
          {
            id: "11111111-1111-4111-8111-111111111111",
            name: "Contact form",
            scopes: ["read", "write"],
            createdAtIso: "2026-01-01T00:00:00.000Z",
            lastUsedAtIso: "2026-07-01T10:00:00.000Z",
          },
        ]}
      />,
    );
    expect(screen.queryByText(SETTINGS_STRINGS.apiTokensNeverUsed)).toBeNull();
  });

  it("keeps a created token listed once after the refresh returns it", async () => {
    const { rerender } = render(<ApiTokensCard tokens={[]} />);
    fireEvent.click(screen.getByRole("button", { name: SETTINGS_STRINGS.apiTokensCreate }));
    const nameField = await screen.findByLabelText(SETTINGS_STRINGS.apiTokensNameLabel);
    fireEvent.change(nameField, { target: { value: "Contact form" } });
    fireEvent.click(screen.getByRole("button", { name: SETTINGS_STRINGS.apiTokensSubmit }));
    await screen.findByText(SETTINGS_STRINGS.apiTokensCreatedTitle);
    fireEvent.click(screen.getByRole("button", { name: SETTINGS_STRINGS.apiTokensDone }));
    rerender(
      <ApiTokensCard
        tokens={[
          {
            id: "t1",
            name: "Contact form",
            scopes: ["read", "write"],
            createdAtIso: "2026-01-01T00:00:00.000Z",
            lastUsedAtIso: null,
          },
        ]}
      />,
    );
    expect(screen.getAllByText("Contact form")).toHaveLength(1);
  });

  it("drops a created token once a later refresh no longer lists it", async () => {
    const { rerender } = render(<ApiTokensCard tokens={[]} />);
    fireEvent.click(screen.getByRole("button", { name: SETTINGS_STRINGS.apiTokensCreate }));
    const nameField = await screen.findByLabelText(SETTINGS_STRINGS.apiTokensNameLabel);
    fireEvent.change(nameField, { target: { value: "Contact form" } });
    fireEvent.click(screen.getByRole("button", { name: SETTINGS_STRINGS.apiTokensSubmit }));
    await screen.findByText(SETTINGS_STRINGS.apiTokensCreatedTitle);
    fireEvent.click(screen.getByRole("button", { name: SETTINGS_STRINGS.apiTokensDone }));
    rerender(
      <ApiTokensCard
        tokens={[
          {
            id: "t1",
            name: "Contact form",
            scopes: ["read", "write"],
            createdAtIso: "2026-01-01T00:00:00.000Z",
            lastUsedAtIso: null,
          },
        ]}
      />,
    );
    rerender(<ApiTokensCard tokens={[]} />);
    expect(screen.queryByText("Contact form")).toBeNull();
    expect(screen.getByText(EMPTY)).not.toBeNull();
  });

  it("hides a token as soon as it is revoked, before the refresh lands", async () => {
    render(<ApiTokensCard tokens={TOKENS} />);
    fireEvent.click(screen.getByRole("button", { name: SETTINGS_STRINGS.apiTokensRevoke }));
    await vi.waitFor(() => expect(screen.queryByText("Contact form")).toBeNull());
    expect(screen.getByText(EMPTY)).not.toBeNull();
  });

  it("formats created and last-used timestamps in the viewer's zone, identically on server and client", () => {
    const tree = (
      <ViewerTimeZoneProvider value="Europe/Rome">
        <ApiTokensCard tokens={TIMED_TOKENS} />
      </ViewerTimeZoneProvider>
    );
    const serverMarkup = renderToStaticMarkup(tree);
    render(tree);
    const created = "1/1/2026, 1:00:00 AM";
    const lastUsed = "7/1/2026, 12:00:00 PM";
    expect(serverMarkup).toContain(created);
    expect(serverMarkup).toContain(lastUsed);
    expect(document.body.textContent).toContain(created);
    expect(document.body.textContent).toContain(lastUsed);
  });

  it("does not render a guessed timestamp when the viewer uses the browser default", () => {
    const serverMarkup = renderToStaticMarkup(<ApiTokensCard tokens={TIMED_TOKENS} />);
    expect(serverMarkup).not.toMatch(/\d{1,2}\/\d{1,2}\/\d{4}/);
  });

  it("lists name, scopes, created and last used", () => {
    render(<ApiTokensCard tokens={TOKENS} />);
    expect(screen.getByText("Contact form")).not.toBeNull();
    expect(screen.getByText(SETTINGS_STRINGS.apiTokensNeverUsed)).not.toBeNull();
  });

  it("revokes a token through the action and removes its row", async () => {
    render(<ApiTokensCard tokens={TOKENS} />);
    fireEvent.click(screen.getByRole("button", { name: SETTINGS_STRINGS.apiTokensRevoke }));
    await vi.waitFor(() =>
      expect(revokeApiTokenAction).toHaveBeenLastCalledWith(
        { id: "11111111-1111-4111-8111-111111111111" },
        "csrf",
      ),
    );
    await vi.waitFor(() => expect(screen.queryByText("Contact form")).toBeNull());
    expect(screen.getByText(EMPTY)).not.toBeNull();
  });

  it("creates a token through the dialog and shows the secret once", async () => {
    render(<ApiTokensCard tokens={[]} />);
    fireEvent.click(screen.getByRole("button", { name: SETTINGS_STRINGS.apiTokensCreate }));
    const nameField = await screen.findByLabelText(SETTINGS_STRINGS.apiTokensNameLabel);
    fireEvent.change(nameField, { target: { value: "Contact form" } });
    fireEvent.click(screen.getByRole("button", { name: SETTINGS_STRINGS.apiTokensSubmit }));
    expect(await screen.findByText(SETTINGS_STRINGS.apiTokensCreatedTitle)).not.toBeNull();
    expect(screen.getByLabelText(SETTINGS_STRINGS.apiTokensTokenLabel)).toHaveProperty(
      "value",
      "wd_AAAAAAAAAAAA_secret",
    );
    fireEvent.click(screen.getByRole("button", { name: SETTINGS_STRINGS.apiTokensDone }));
  });

  it("shows a create failure inside the open dialog instead of behind it", async () => {
    vi.mocked(createApiTokenAction).mockResolvedValueOnce({
      ok: false,
      error: { id: "E_API_008" },
    });
    render(<ApiTokensCard tokens={[]} />);
    fireEvent.click(screen.getByRole("button", { name: SETTINGS_STRINGS.apiTokensCreate }));
    await screen.findByRole("dialog");
    fireEvent.click(screen.getByRole("button", { name: SETTINGS_STRINGS.apiTokensSubmit }));
    const dialog = screen.getByRole("dialog");
    expect(await within(dialog).findByText(SETTINGS_STRINGS.apiTokensCreateError)).not.toBeNull();
    expect(screen.getAllByText(SETTINGS_STRINGS.apiTokensCreateError)).toHaveLength(1);
  });

  it("clears a create failure when the dialog is closed and reopened", async () => {
    vi.mocked(createApiTokenAction).mockResolvedValueOnce({
      ok: false,
      error: { id: "E_API_008" },
    });
    render(<ApiTokensCard tokens={[]} />);
    fireEvent.click(screen.getByRole("button", { name: SETTINGS_STRINGS.apiTokensCreate }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(screen.getByRole("button", { name: SETTINGS_STRINGS.apiTokensSubmit }));
    await within(dialog).findByText(SETTINGS_STRINGS.apiTokensCreateError);
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    await vi.waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    fireEvent.click(screen.getByRole("button", { name: SETTINGS_STRINGS.apiTokensCreate }));
    const reopened = await screen.findByRole("dialog");
    expect(within(reopened).queryByText(SETTINGS_STRINGS.apiTokensCreateError)).toBeNull();
  });

  it("keeps a revoke failure on the card and out of the create dialog", async () => {
    vi.mocked(revokeApiTokenAction).mockResolvedValueOnce({
      ok: false,
      error: { id: "E_API_008" },
    });
    render(<ApiTokensCard tokens={TOKENS} />);
    fireEvent.click(screen.getByRole("button", { name: SETTINGS_STRINGS.apiTokensRevoke }));
    await screen.findByText(SETTINGS_STRINGS.apiTokensRevokeError);
    fireEvent.click(screen.getByRole("button", { name: SETTINGS_STRINGS.apiTokensCreate }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).queryByText(SETTINGS_STRINGS.apiTokensRevokeError)).toBeNull();
    expect(within(dialog).queryByText(SETTINGS_STRINGS.apiTokensCreateError)).toBeNull();
  });

  it("labels both scope checkboxes visibly and toggles them from the label", async () => {
    render(<ApiTokensCard tokens={[]} />);
    fireEvent.click(screen.getByRole("button", { name: SETTINGS_STRINGS.apiTokensCreate }));
    const readBox = await screen.findByRole("checkbox", {
      name: SETTINGS_STRINGS.apiTokensScopeRead,
    });
    const writeBox = screen.getByRole("checkbox", {
      name: SETTINGS_STRINGS.apiTokensScopeWrite,
    });
    expect(screen.getByText(SETTINGS_STRINGS.apiTokensScopeRead)).not.toBeNull();
    expect(screen.getByText(SETTINGS_STRINGS.apiTokensScopeWrite)).not.toBeNull();
    expect(readBox.getAttribute("aria-checked")).toBe("true");
    expect(writeBox.getAttribute("aria-checked")).toBe("true");
    fireEvent.click(screen.getByText(SETTINGS_STRINGS.apiTokensScopeRead));
    expect(readBox.getAttribute("aria-checked")).toBe("false");
  });
});
