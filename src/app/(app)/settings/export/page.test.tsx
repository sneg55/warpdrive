// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { EXPORT_ENTITIES } from "@/constants/exportEntities";

const mocks = vi.hoisted(() => ({ createContext: vi.fn() }));
vi.mock("@/server/trpc/context", () => ({ createContext: mocks.createContext }));

import ExportPage from "./page";

function signInWith(flags: string[]): void {
  mocks.createContext.mockResolvedValue({
    actor: {
      id: "actor-1",
      type: "regular",
      isActive: true,
      groupIds: new Set(),
      flags: new Set(flags),
    },
  });
}

afterEach(cleanup);

describe("ExportPage", () => {
  it("links to the download of every entity", async () => {
    signInWith(["data.export"]);
    render(await ExportPage());
    expect(screen.getAllByRole("heading", { level: 1, name: "Export data" })).toHaveLength(1);
    const links = screen.getAllByRole("link", { name: /^Download .* as CSV$/ });
    expect(links.map((a) => a.getAttribute("href"))).toEqual(
      EXPORT_ENTITIES.map((entity) => `/settings/export/${entity}`),
    );
    for (const link of links) expect(link.hasAttribute("download")).toBe(true);
  });

  it("offers no download without data.export", async () => {
    signInWith(["data.import"]);
    render(await ExportPage());
    expect(screen.queryAllByRole("link")).toHaveLength(0);
    expect(screen.getByText("You do not have permission to export data.")).toBeTruthy();
  });
});
