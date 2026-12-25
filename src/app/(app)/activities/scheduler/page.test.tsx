// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const signedIn = vi.hoisted(() => ({ actor: null as { id: string } | null }));
const seen = vi.hoisted(() => vi.fn());
const company = vi.hoisted(() => ({ schedulerOn: true }));

vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw new TypeError(`redirected to ${path}`);
  },
}));
vi.mock("@/features/scheduling/companySwitch", () => ({
  isSchedulerOn: () => Promise.resolve(company.schedulerOn),
}));
vi.mock("@/server/trpc/context", () => ({ createContext: () => Promise.resolve(signedIn) }));
vi.mock("@/server/trpc/root", () => ({
  createCaller: () => ({
    scheduling: {
      links: () => Promise.resolve(["a link"]),
      unsent: () => Promise.resolve({ count: 2 }),
    },
  }),
}));
vi.mock("@/features/scheduling/ui/SchedulerClient", () => ({
  SchedulerClient: (props: object) => {
    seen(props);
    return null;
  },
}));

import SchedulerPage, { metadata } from "./page";

beforeEach(() => {
  company.schedulerOn = true;
  signedIn.actor = { id: "u1" };
});
afterEach(() => {
  cleanup();
  seen.mockReset();
});

const page = (params: Record<string, string | string[]> = {}) =>
  SchedulerPage({ searchParams: Promise.resolve(params) });

it("is titled Meeting scheduler and starts with the viewer's links", async () => {
  render(await page({ connect: "ok" }));
  expect(metadata.title).toBe("Meeting scheduler");
  expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Meeting scheduler");
  expect(screen.getByText("Meeting scheduler", { selector: "[aria-current]" })).toBeInTheDocument();
  expect(seen).toHaveBeenCalledWith({
    initialLinks: ["a link"],
    initialUnsent: { count: 2 },
    returned: "ok",
  });
});

it("ignores a repeated or missing connect value", async () => {
  render(await page({ connect: ["ok", "error"] }));
  render(await page());
  expect(seen.mock.calls.map(([props]) => (props as { returned: unknown }).returned)).toEqual([
    null,
    null,
  ]);
});

it("sends a signed-out visitor to the login page", async () => {
  signedIn.actor = null;
  await expect(page()).rejects.toThrow("redirected to /login");
});

it("goes to the activity list when the company has turned the scheduler off", async () => {
  company.schedulerOn = false;
  await expect(page()).rejects.toThrow("redirected to /activities/list");
});
