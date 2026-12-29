// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { STRINGS } from "@/constants/strings";
import type { ConnectionsSectionProps } from "@/types/extensionUi";

const env = { MCP_ENABLED: true, BASE_URL: "https://crm.example.com" };
const listConnections = vi.fn(() => Promise.resolve([]));
const listApiTokensForUser = vi.hoisted(() =>
  vi.fn<(db: unknown, userId: string, signal: AbortSignal) => Promise<never[]>>(() =>
    Promise.resolve([]),
  ),
);

vi.mock("@/config/env", () => ({ env }));
vi.mock("@/db/client", () => ({ db: {} }));
vi.mock("@/server/trpc/context", () => ({
  createContext: vi.fn(() => Promise.resolve({ db: {}, actor: { type: "member" } })),
}));
vi.mock("@/server/trpc/root", () => ({
  createCaller: () => ({ oauth: { listConnections } }),
}));
vi.mock("./ConnectionsClient", () => ({
  ConnectionsClient: () => <div>{STRINGS.settings.connectedAppsEmpty}</div>,
}));
vi.mock("./ApiTokensCard", () => ({
  ApiTokensCard: ({ tokens }: { tokens: unknown[] }) => (
    <div data-testid="api-tokens-card">{tokens.length} tokens</div>
  ),
}));
vi.mock("@/features/api/tokensRepo", () => ({
  listApiTokensForUser,
}));

const connectionsSection = vi.hoisted(() => vi.fn());
vi.mock("@/extensions/server/connections", () => ({
  ConnectionsSection: (props: ConnectionsSectionProps) => {
    connectionsSection(props);
    return <p>Gadget connection</p>;
  },
}));

const pageProps = { searchParams: Promise.resolve({ notice: "error" }) };

afterEach(cleanup);

describe("ConnectionsPage", () => {
  it("shows the connect card with the MCP endpoint when the server is enabled", async () => {
    env.MCP_ENABLED = true;
    const { default: Page } = await import("./page");
    render(await Page(pageProps));
    expect(screen.getByLabelText(STRINGS.settings.mcpConnectServerUrl)).toHaveProperty(
      "value",
      "https://crm.example.com/api/mcp",
    );
  });

  it("hides the connect card when the MCP server is disabled", async () => {
    env.MCP_ENABLED = false;
    const { default: Page } = await import("./page");
    render(await Page(pageProps));
    expect(screen.queryByText(STRINGS.settings.mcpConnectTitle)).toBeNull();
    expect(screen.getByText(STRINGS.settings.connectedAppsEmpty)).not.toBeNull();
  });

  it("requests tokens with a fresh, unaborted signal on every render", async () => {
    listApiTokensForUser.mockClear();
    const { default: Page } = await import("./page");
    render(await Page(pageProps));
    render(await Page(pageProps));
    const calls = listApiTokensForUser.mock.calls;
    expect(calls).toHaveLength(2);
    const first = calls[0]?.[2];
    const second = calls[1]?.[2];
    expect(first?.aborted).toBe(false);
    expect(second?.aborted).toBe(false);
    expect(second).not.toBe(first);
  });

  it("renders the extension section above the connections, with the actor and the query", async () => {
    env.MCP_ENABLED = true;
    const { default: Page } = await import("./page");
    render(await Page(pageProps));
    const section = screen.getByText("Gadget connection");
    expect(section.nextElementSibling?.textContent).toBe(STRINGS.settings.connectedAppsEmpty);
    expect(connectionsSection).toHaveBeenLastCalledWith({
      actor: { type: "member" },
      searchParams: pageProps.searchParams,
    });
  });
});
