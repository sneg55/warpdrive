// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { CountBadge } from "@/components/ui/CountBadge";

vi.mock("./useInboxRealtime", () => ({ useInboxRealtime: vi.fn() }));
vi.mock("@/lib/trpc-client", () => ({
  trpc: {
    email: { inbox: { unreadCount: { useQuery: () => ({ data: 3 }) } } },
    xDms: {
      enabled: { useQuery: () => ({ data: false }) },
      unreadCount: { useQuery: () => ({ data: 0 }) },
    },
  },
}));

import { InboxNavBadge } from "./InboxNavBadge";

afterEach(cleanup);

it("draws the side menu count exactly like every other count", () => {
  render(<InboxNavBadge selfActorId="u1" />);
  const nav = screen.getByRole("status", { name: "3 unread" }).className;
  cleanup();
  render(<CountBadge>3</CountBadge>);
  expect(nav).toBe(screen.getByText("3").className);
});
