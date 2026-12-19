// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { SETTINGS_STRINGS } from "@/constants/settingsStrings";
import { ViewerTimeZoneProvider } from "@/lib/useViewerZone";

beforeAll(() => {
  Element.prototype.scrollIntoView = vi.fn();
  Element.prototype.hasPointerCapture = vi.fn();
  Element.prototype.releasePointerCapture = vi.fn();
});

const mintResult = vi.hoisted(() => ({
  value: {
    ok: true as const,
    value: {
      id: "t1",
      token: "wd_AAAAAAAAAAAA_secret",
      tokenId: "AAAAAAAAAAAA",
      name: "Integration",
      scopes: ["write"],
    },
  },
}));

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/utils/csrfCookie", () => ({ readCsrfToken: () => "csrf" }));
vi.mock("@/features/api/actions", () => ({
  adminCreateApiTokenAction: vi.fn(() => Promise.resolve(mintResult.value)),
  adminRevokeApiTokenAction: vi.fn(() => Promise.resolve({ ok: true, value: null })),
}));

import { AdminApiTokensCard } from "./AdminApiTokensCard";

afterEach(cleanup);

const ALICE_ID = "22222222-2222-4222-8222-222222222222";
const USERS = [
  { id: "11111111-1111-4111-8111-111111111111", name: "Website forms" },
  { id: ALICE_ID, name: "Alice" },
];

const TOKENS = [
  {
    id: "t0",
    userId: ALICE_ID,
    userName: "Alice",
    name: "Personal",
    scopes: ["read"],
    createdAtIso: "2026-01-01T00:00:00.000Z",
    lastUsedAtIso: null,
    revokedAtIso: "2026-02-01T00:00:00.000Z",
  },
];

const TIMED_TOKENS = [
  {
    id: "t1",
    userId: ALICE_ID,
    userName: "Alice",
    name: "Timed token",
    scopes: ["read"],
    createdAtIso: "2026-01-01T00:00:00.000Z",
    lastUsedAtIso: null,
    revokedAtIso: null,
  },
];

describe("AdminApiTokensCard", () => {
  it("lists every workspace token with its owner and revoked state", () => {
    render(<AdminApiTokensCard tokens={TOKENS} users={USERS} />);
    expect(screen.getByText(/Personal/)).not.toBeNull();
    expect(screen.getByText(/· Alice/)).not.toBeNull();
    expect(screen.getByText(SETTINGS_STRINGS.adminApiTokensRevoked)).not.toBeNull();
  });

  it("shows an empty state when there are no tokens", () => {
    render(<AdminApiTokensCard tokens={[]} users={USERS} />);
    expect(screen.getByText(SETTINGS_STRINGS.adminApiTokensEmpty)).not.toBeNull();
  });

  it("shows a token revoked elsewhere once the refreshed list arrives", () => {
    const { rerender } = render(<AdminApiTokensCard tokens={TIMED_TOKENS} users={USERS} />);
    expect(screen.queryByText(SETTINGS_STRINGS.adminApiTokensRevoked)).toBeNull();
    rerender(
      <AdminApiTokensCard
        tokens={[
          {
            id: "t1",
            userId: ALICE_ID,
            userName: "Alice",
            name: "Timed token",
            scopes: ["read"],
            createdAtIso: "2026-01-01T00:00:00.000Z",
            lastUsedAtIso: null,
            revokedAtIso: "2026-03-01T00:00:00.000Z",
          },
        ]}
        users={USERS}
      />,
    );
    expect(screen.getByText(SETTINGS_STRINGS.adminApiTokensRevoked)).not.toBeNull();
  });

  it("lists a token minted elsewhere once the refreshed list arrives", () => {
    const { rerender } = render(<AdminApiTokensCard tokens={[]} users={USERS} />);
    rerender(<AdminApiTokensCard tokens={TIMED_TOKENS} users={USERS} />);
    expect(screen.getByText(/Timed token/)).not.toBeNull();
  });

  it("keeps a minted token listed once after the refresh returns it", async () => {
    const { rerender } = render(<AdminApiTokensCard tokens={[]} users={USERS} />);
    fireEvent.change(screen.getByLabelText(SETTINGS_STRINGS.apiTokensNameLabel), {
      target: { value: "Integration" },
    });
    fireEvent.click(screen.getByRole("button", { name: SETTINGS_STRINGS.adminApiTokensMint }));
    await screen.findByText(SETTINGS_STRINGS.apiTokensCreatedTitle);
    rerender(
      <AdminApiTokensCard
        tokens={[
          {
            id: "t1",
            userId: ALICE_ID,
            userName: "Alice",
            name: "Integration",
            scopes: ["write"],
            createdAtIso: "2026-01-01T00:00:00.000Z",
            lastUsedAtIso: null,
            revokedAtIso: null,
          },
        ]}
        users={USERS}
      />,
    );
    expect(screen.getAllByText(/Integration/)).toHaveLength(1);
  });

  it("marks a token revoked as soon as the revoke succeeds, before the refresh lands", async () => {
    render(<AdminApiTokensCard tokens={TIMED_TOKENS} users={USERS} />);
    fireEvent.click(screen.getByRole("button", { name: SETTINGS_STRINGS.apiTokensRevoke }));
    expect(await screen.findByText(SETTINGS_STRINGS.adminApiTokensRevoked)).not.toBeNull();
  });

  it("formats the created timestamp in the viewer's zone, identically on server and client", () => {
    const tree = (
      <ViewerTimeZoneProvider value="Europe/Rome">
        <AdminApiTokensCard tokens={TIMED_TOKENS} users={USERS} />
      </ViewerTimeZoneProvider>
    );
    const serverMarkup = renderToStaticMarkup(tree);
    render(tree);
    const created = "1/1/2026, 1:00:00 AM";
    expect(serverMarkup).toContain(created);
    expect(document.body.textContent).toContain(created);
  });

  it("does not render a guessed timestamp when the viewer uses the browser default", () => {
    const serverMarkup = renderToStaticMarkup(
      <AdminApiTokensCard tokens={TIMED_TOKENS} users={USERS} />,
    );
    expect(serverMarkup).not.toMatch(/\d{1,2}\/\d{1,2}\/\d{4}/);
  });

  it("mints a token for the selected user and shows the secret once", async () => {
    render(<AdminApiTokensCard tokens={[]} users={USERS} />);
    fireEvent.change(screen.getByLabelText(SETTINGS_STRINGS.apiTokensNameLabel), {
      target: { value: "Integration" },
    });
    fireEvent.click(screen.getByRole("button", { name: SETTINGS_STRINGS.adminApiTokensMint }));
    expect(await screen.findByText(SETTINGS_STRINGS.apiTokensCreatedTitle)).not.toBeNull();
    expect(screen.getByLabelText(SETTINGS_STRINGS.apiTokensTokenLabel)).toHaveProperty(
      "value",
      "wd_AAAAAAAAAAAA_secret",
    );
  });

  it("labels both scope checkboxes visibly", () => {
    render(<AdminApiTokensCard tokens={[]} users={USERS} />);
    expect(screen.getByText(SETTINGS_STRINGS.apiTokensScopeRead)).not.toBeNull();
    expect(screen.getByText(SETTINGS_STRINGS.apiTokensScopeWrite)).not.toBeNull();
    expect(
      screen.getByRole("checkbox", { name: SETTINGS_STRINGS.apiTokensScopeRead }),
    ).not.toBeNull();
    expect(
      screen.getByRole("checkbox", { name: SETTINGS_STRINGS.apiTokensScopeWrite }),
    ).not.toBeNull();
  });
});
