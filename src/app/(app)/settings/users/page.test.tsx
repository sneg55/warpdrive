// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PERMISSION_FLAGS } from "@/constants/permissionFlags";
import { SETTINGS_STRINGS } from "@/constants/settingsStrings";

const ACTIVE_ID = "11111111-1111-4111-8111-111111111111";
const INACTIVE_ID = "22222222-2222-4222-8222-222222222222";

const userRows = [
  {
    id: ACTIVE_ID,
    name: "Active Annie",
    email: "annie@example.com",
    isAdmin: false,
    isActive: true,
    invitedAt: null,
    permissionSetId: null,
  },
  {
    id: INACTIVE_ID,
    name: "Gone Gus",
    email: "gus@example.com",
    isAdmin: false,
    isActive: false,
    invitedAt: null,
    permissionSetId: null,
  },
];

const listUsers = vi.fn(() => Promise.resolve(userRows));
const listPermissionSets = vi.fn(() => Promise.resolve([]));
const listAllApiTokens = vi.fn(() => Promise.resolve([]));

const actor: { type: string; flags: Set<string> } = {
  type: "admin",
  flags: new Set(),
};

vi.mock("@/db/client", () => ({ db: {} }));
vi.mock("@/server/trpc/context", () => ({
  createContext: vi.fn(() => Promise.resolve({ db: {}, actor })),
}));
vi.mock("@/features/identity/users.service", () => ({ listUsers }));
vi.mock("@/features/identity/permission-sets.service", () => ({ listPermissionSets }));
vi.mock("@/features/api/tokensRepo", () => ({ listAllApiTokens }));
vi.mock("./UsersClient", () => ({
  UsersClient: () => <div>users-client</div>,
}));
vi.mock("./AdminApiTokensCard", () => ({
  AdminApiTokensCard: ({ users }: { users: { id: string }[] }) => (
    <div>
      <span>admin-api-tokens</span>
      <ul>
        {users.map((u) => (
          <li key={u.id}>picker:{u.id}</li>
        ))}
      </ul>
    </div>
  ),
}));

afterEach(() => {
  cleanup();
  listUsers.mockClear();
  listPermissionSets.mockClear();
  listAllApiTokens.mockClear();
});

describe("UsersPage", () => {
  it("renders the users list for a manager but no API tokens card and reads no tokens", async () => {
    actor.type = "user";
    actor.flags = new Set([PERMISSION_FLAGS.MANAGE]);
    const { default: Page } = await import("./page");
    render(await Page());
    expect(screen.getByText("users-client")).toBeInTheDocument();
    expect(screen.queryByText("admin-api-tokens")).not.toBeInTheDocument();
    expect(listAllApiTokens).not.toHaveBeenCalled();
  });

  it("renders the API tokens card for an admin with only active users in the picker", async () => {
    actor.type = "admin";
    actor.flags = new Set();
    const { default: Page } = await import("./page");
    render(await Page());
    expect(screen.getByText("users-client")).toBeInTheDocument();
    expect(screen.getByText("admin-api-tokens")).toBeInTheDocument();
    expect(screen.getByText(`picker:${ACTIVE_ID}`)).toBeInTheDocument();
    expect(screen.queryByText(`picker:${INACTIVE_ID}`)).not.toBeInTheDocument();
    expect(listAllApiTokens).toHaveBeenCalledTimes(1);
  });

  it("turns away a member without permissions.manage", async () => {
    actor.type = "user";
    actor.flags = new Set();
    const { default: Page } = await import("./page");
    render(await Page());
    expect(screen.getByText(SETTINGS_STRINGS.requiresAdmin)).toBeInTheDocument();
    expect(screen.queryByText("users-client")).not.toBeInTheDocument();
    expect(screen.queryByText("admin-api-tokens")).not.toBeInTheDocument();
    expect(listAllApiTokens).not.toHaveBeenCalled();
  });
});
