// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { Box } from "lucide-react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ usePathname: () => "/settings/users" }));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

vi.mock("@/extensions/client/settingsNav", () => ({
  extensionSettingsNavItems: ({ isAdmin }: { isAdmin: boolean }) =>
    isAdmin ? [{ href: "/settings/gadgets", label: "Gadgets", icon: Box }] : [],
}));

import { SettingsNav } from "./SettingsNav";

afterEach(cleanup);

function renderNav(props: Partial<React.ComponentProps<typeof SettingsNav>>): void {
  render(
    <SettingsNav
      isAdmin={false}
      canManageCompany={false}
      canImport={false}
      canExport={false}
      {...props}
    />,
  );
}

describe("SettingsNav", () => {
  it("renders a leading icon on each nav item (Pipedrive parity)", () => {
    renderNav({ isAdmin: true, canManageCompany: true, canImport: true });
    const profile = screen.getByRole("link", { name: /Personal preferences/ });
    expect(profile.querySelector("svg")).not.toBeNull();
  });

  it("marks the active item with the Pipedrive blue treatment (not the neutral gray)", () => {
    renderNav({ isAdmin: true, canManageCompany: true, canImport: true });
    const active = screen.getByRole("link", { name: /Users/ });
    expect(active.getAttribute("aria-current")).toBe("page");
    expect(active.className).toMatch(/text-blue-700/);
    expect(active.className).toMatch(/bg-blue-50/);
    expect(active.className).not.toContain("bg-accent");
  });

  it("renders idle items in the foreground color, not muted gray (PD near-black)", () => {
    renderNav({ isAdmin: true, canManageCompany: true, canImport: true });
    const idle = screen.getByRole("link", { name: /Notifications/ });
    expect(idle.getAttribute("aria-current")).toBeNull();
    expect(idle.className).toContain("text-foreground");
  });

  it("links Connected apps from every account settings menu", () => {
    renderNav({ isAdmin: false, canManageCompany: false, canImport: false });
    expect(screen.getByRole("link", { name: /Connected apps/ })).toHaveAttribute(
      "href",
      "/settings/connections",
    );
  });

  it("shows Enrichment to a real admin", () => {
    renderNav({ isAdmin: true, canManageCompany: true, canImport: false });
    expect(screen.getByRole("link", { name: /Enrichment/ })).toHaveAttribute(
      "href",
      "/settings/enrichment",
    );
  });

  it("hides Enrichment from a manager who is not an admin, keeping the rest of the section", () => {
    renderNav({ isAdmin: false, canManageCompany: true, canImport: false });
    expect(screen.getByRole("link", { name: /Users/ })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Enrichment/ })).toBeNull();
  });

  it("renders no company section for a user with neither admin nor manage", () => {
    renderNav({ isAdmin: false, canManageCompany: false, canImport: false });
    expect(screen.queryByText("Company overview")).toBeNull();
    expect(screen.queryByRole("link", { name: /Users/ })).toBeNull();
    expect(screen.queryByRole("link", { name: /Enrichment/ })).toBeNull();
  });

  it("links Export data only for a user who can export", () => {
    renderNav({ canManageCompany: true, canImport: true });
    expect(screen.queryByRole("link", { name: "Export data" })).toBeNull();
    cleanup();
    renderNav({ canExport: true });
    expect(screen.getByRole("link", { name: "Export data" })).toHaveAttribute(
      "href",
      "/settings/export",
    );
    expect(screen.queryByRole("link", { name: "Import data" })).toBeNull();
  });

  it("lists extension items in the company section, before the data items", () => {
    renderNav({ isAdmin: true, canManageCompany: true, canImport: true });
    const names = screen.getAllByRole("link").map((l) => l.textContent);
    expect(names.indexOf("Gadgets")).toBe(names.indexOf("Team mailboxes") + 1);
    expect(names.indexOf("Import data")).toBe(names.indexOf("Gadgets") + 1);
  });

  it("lets the extension hide its items from a viewer without the access it needs", () => {
    renderNav({ isAdmin: false, canManageCompany: true });
    expect(screen.queryByRole("link", { name: "Gadgets" })).toBeNull();
  });
});
