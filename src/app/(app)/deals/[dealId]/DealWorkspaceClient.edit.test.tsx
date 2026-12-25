// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { QueryClientProvider, useQuery } from "@tanstack/react-query";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type React from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { ActivitySeed } from "@/features/deal-workspace/composer/useActivitySeed";
import { makeQueryClient } from "@/lib/queryClient";

const read = vi.hoisted(() => vi.fn<() => Promise<unknown>>());
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {}, push: () => {} }) }));
vi.mock("@/lib/trpc-client", () => {
  const none = { useQuery: () => ({ data: undefined }) };
  const getForEdit = {
    useQuery: (input: { id: string }, options: object) =>
      useQuery({ queryKey: ["getForEdit", input.id], queryFn: read, ...options }),
  };
  return {
    trpc: {
      useUtils: () => ({ activities: { listForEntity: { invalidate: () => {} } } }),
      activities: { listForEntity: none, getForEdit },
      deal: { participants: none },
    },
  };
});
vi.mock("@/features/deal-workspace/header/DealHeader", () => ({ DealHeader: () => null }));
vi.mock("@/features/deal-workspace/DealSidebar", () => ({ DealSidebar: () => null }));
vi.mock("./tabs", () => ({
  WorkspaceTabs: ({ onEditActivity }: { onEditActivity: (id: string) => void }) => (
    <button type="button" onClick={() => onEditActivity("a1")}>
      Edit
    </button>
  ),
}));
vi.mock("@/features/compose/SharedComposeBar", () => ({
  SharedComposeBar: (props: { editing: ActivitySeed | null; onEditCancel: () => void }) => {
    seen.push(props.editing);
    return (
      <button type="button" onClick={props.onEditCancel}>
        Close
      </button>
    );
  },
}));

import { DealWorkspaceClient } from "./DealWorkspaceClient";
import { workspace } from "./dealWorkspaceFixture";

const seen: (ActivitySeed | null)[] = [];
const client = makeQueryClient();
const Page = (): React.ReactNode => (
  <QueryClientProvider client={client}>
    <DealWorkspaceClient
      workspace={workspace as never}
      selfActorId="u1"
      emailAccountId={null}
      canChangeOwner={false}
      canDelete
      assignableUsers={[]}
      initialHiddenBlocks={[]}
      baseCurrency="USD"
      scheduleFollowUpAfterWon={false}
      hiddenOrgFields={new Set()}
      hiddenPersonFields={new Set()}
    />
  </QueryClientProvider>
);
const press = (name: string) => userEvent.click(screen.getByRole("button", { name }));
const states = () => [...new Set(seen.map((seed) => seed?.state ?? "closed"))];
const openedWith = () =>
  seen.flatMap((seed) => (seed?.state === "ready" ? [seed.activity.dueAt] : []));

beforeEach(() => {
  seen.length = 0;
});
afterEach(cleanup);

it("reads the activity again each time the editor opens, and never shows the old one", async () => {
  read.mockResolvedValueOnce({ id: "a1", dueAt: "10:00" });
  render(<Page />);
  await press("Edit");
  await vi.waitFor(() => expect(openedWith()).toContain("10:00"));
  await press("Close");
  seen.length = 0;
  read.mockResolvedValueOnce({ id: "a1", dueAt: "14:00" });

  await press("Edit");

  await vi.waitFor(() => expect(openedWith()).toContain("14:00"));
  expect(openedWith()).not.toContain("10:00");
  expect(states()).toEqual(["loading", "ready"]);
});

it("says when the activity cannot be read, and tries again on request", async () => {
  read.mockRejectedValueOnce(new TypeError("offline"));
  render(<Page />);
  await press("Edit");
  await vi.waitFor(() => expect(seen.at(-1)?.state).toBe("failed"));
  read.mockResolvedValueOnce({ id: "a1", dueAt: "14:00" });

  const failed = seen.at(-1);
  if (failed?.state === "failed") failed.tryAgain();

  await vi.waitFor(() => expect(openedWith()).toContain("14:00"));
});
