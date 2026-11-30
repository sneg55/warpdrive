// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const actor: { id: string; type: "admin" | "regular"; flags: Set<string> } = {
  id: "actor-1",
  type: "regular",
  flags: new Set<string>(),
};

vi.mock("@/db/client", () => ({ db: {} }));
vi.mock("@/server/trpc/context", () => ({
  createContext: vi.fn(() => Promise.resolve({ actor })),
}));
vi.mock("@/features/email/emailAuthoringReads", () => ({
  listSignatures: vi.fn(() => Promise.resolve([])),
  listTemplatesForSettings: vi.fn(() => Promise.resolve([])),
}));
vi.mock("./TemplatesSettingsClient", () => ({
  TemplatesSettingsClient: ({ canShare }: { canShare: boolean }) => (
    <div>{canShare ? "Templates client can share" : "Templates client private only"}</div>
  ),
}));
vi.mock("./SignaturesSettingsClient", () => ({
  SignaturesSettingsClient: () => <div>Signatures client</div>,
}));

afterEach(() => {
  cleanup();
  actor.type = "regular";
  actor.flags = new Set<string>();
});

describe("EmailSettingsPage", () => {
  it("renders the settings breadcrumb", async () => {
    const { default: EmailSettingsPage } = await import("./page");
    render(await EmailSettingsPage());

    expect(screen.getByRole("link", { name: "Settings" }).getAttribute("href")).toBe("/settings");
    expect(screen.getByRole("heading", { level: 1, name: "Email templates" })).not.toBeNull();
  });

  it("lets an admin share templates without the filter.share flag", async () => {
    actor.type = "admin";
    const { default: EmailSettingsPage } = await import("./page");
    render(await EmailSettingsPage());

    expect(screen.getByText("Templates client can share")).not.toBeNull();
  });

  it("keeps a regular user without filter.share to private templates", async () => {
    const { default: EmailSettingsPage } = await import("./page");
    render(await EmailSettingsPage());

    expect(screen.getByText("Templates client private only")).not.toBeNull();
  });
});
