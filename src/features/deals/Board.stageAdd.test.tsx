// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";

vi.mock("./useBoardRealtime", () => ({ useBoardRealtime: () => {} }));
vi.mock("@/features/presence/ui/PresenceBar", () => ({ PresenceBar: () => null }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {} }),
  usePathname: () => "/pipeline",
}));
vi.mock("@/lib/trpc-client", () => ({
  trpc: {
    useUtils: () => ({
      client: { deal: { board: { query: vi.fn() } } },
      deal: { savedFilters: { invalidate: vi.fn() } },
    }),
    deal: { savedFilters: { useQuery: () => ({ data: [] }) } },
    identity: { assignableUsers: { useQuery: () => ({ data: [] }) } },
    labels: { listByTarget: { useQuery: () => ({ data: [] }) } },
  },
}));
vi.mock("@/features/identity/preferencesActions", () => ({
  setBoardViewAction: () => Promise.resolve({ ok: true }),
}));

import { Board } from "./Board";
import { forgetBoardView } from "./boardViewMemory";

afterEach(() => {
  cleanup();
  forgetBoardView();
});

const PIPE = "11111111-1111-1111-1111-111111111111";
const STAGES = [
  { id: "aaaaaaaa-0000-0000-0000-000000000001", name: "Alpha", order: 0, rottingDays: null },
  { id: "bbbbbbbb-0000-0000-0000-000000000002", name: "Beta", order: 1, rottingDays: null },
];

function renderBoard(stageAddDealEnabled?: boolean): void {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <Board
        pipelineId={PIPE}
        selfActorId="22222222-2222-2222-2222-222222222222"
        stages={STAGES}
        cards={[]}
        pipelines={[{ id: PIPE, name: "Test pipeline", stages: [] }]}
        density="comfortable"
        serverNow={new Date("2026-06-01T00:00:00Z")}
        baseCurrency="USD"
        stageAddDealEnabled={stageAddDealEnabled}
      />
    </QueryClientProvider>,
  );
}

const columnButtons = () => screen.queryAllByRole("button", { name: "Add deal to this stage" });
const toolbarButtons = () => screen.queryAllByRole("button", { name: "+ Deal" });

async function openStageMenu(): Promise<void> {
  await userEvent.setup().click(screen.getByRole("button", { name: "Stage actions: Alpha" }));
}

it.each([
  ["by default", undefined],
  ["when the company has it on", true],
])("offers adding a deal from every stage column %s", async (_case, enabled) => {
  renderBoard(enabled);
  expect(columnButtons()).toHaveLength(STAGES.length);
  await openStageMenu();
  expect(screen.getByRole("menuitem", { name: "Add deal to this stage" })).toBeInTheDocument();
});

it("keeps only the top + Deal button when the company has turned stage adding off", async () => {
  renderBoard(false);
  expect(columnButtons()).toHaveLength(0);
  expect(toolbarButtons().length).toBeGreaterThan(0);
  await openStageMenu();
  expect(screen.queryByRole("menuitem", { name: "Add deal to this stage" })).toBeNull();
  expect(screen.getByRole("menuitem", { name: "Edit pipeline stages" })).toBeInTheDocument();
  expect(screen.getByRole("menuitem", { name: "Collapse column" })).toBeInTheDocument();
});
