// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { SETTINGS_STRINGS } from "@/constants/settingsStrings";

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
      token: "wd_ABCDEFGH2345_secret",
      tokenId: "ABCDEFGH2345",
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

  it("mints a token for the selected user and shows the secret once", async () => {
    render(<AdminApiTokensCard tokens={[]} users={USERS} />);
    fireEvent.change(screen.getByLabelText(SETTINGS_STRINGS.apiTokensNameLabel), {
      target: { value: "Integration" },
    });
    fireEvent.click(screen.getByRole("button", { name: SETTINGS_STRINGS.adminApiTokensMint }));
    expect(await screen.findByText(SETTINGS_STRINGS.apiTokensCreatedTitle)).not.toBeNull();
    expect(screen.getByLabelText(SETTINGS_STRINGS.apiTokensTokenLabel)).toHaveProperty(
      "value",
      "wd_ABCDEFGH2345_secret",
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
