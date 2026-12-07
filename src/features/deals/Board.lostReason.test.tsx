// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeAll, expect, it, vi } from "vitest";
import { baseCard } from "./dealCardTestFixture";

beforeAll(() => {
  Element.prototype.scrollIntoView = vi.fn();
  Element.prototype.hasPointerCapture = vi.fn(() => false);
  Element.prototype.releasePointerCapture = vi.fn();
  global.ResizeObserver = class {
    observe = vi.fn();
    unobserve = vi.fn();
    disconnect = vi.fn();
  };
});

vi.mock("@dnd-kit/core", async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();
  return {
    ...actual,
    DndContext: ({
      children,
      onDragEnd,
    }: {
      children?: ReactNode;
      onDragEnd?: (event: { active: { id: string }; over: { id: string } | null }) => void;
    }) => (
      <div>
        <button
          type="button"
          onClick={() => onDragEnd?.({ active: { id: "d1" }, over: { id: "deal-zone-lost" } })}
        >
          Drop on Lost
        </button>
        {children}
      </div>
    ),
    DragOverlay: () => null,
  };
});
vi.mock("./BoardStages", () => ({ BoardStages: () => null }));
vi.mock("./BoardToolbar", () => ({ BoardToolbar: () => null }));
vi.mock("./useBoardRealtime", () => ({ useBoardRealtime: () => {} }));
const close = vi.hoisted(() => vi.fn());
vi.mock("./useDealClose", () => ({ useDealClose: () => ({ close }) }));
vi.mock("./useDealMove", () => ({
  BOARD_QUERY_KEY: (pipelineId: string) => ["board", pipelineId],
  useDealMove: () => ({ move: vi.fn() }),
}));
const markLostAction = vi.hoisted(() =>
  vi.fn((input: { dealId: string }) =>
    Promise.resolve({ ok: true as const, value: { id: input.dealId } }),
  ),
);
vi.mock("@/features/deal-workspace/actions", () => ({ markLostAction }));
vi.mock("@/utils/csrfCookie", () => ({ readCsrfToken: () => "csrf" }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {} }),
  usePathname: () => "/pipeline",
}));
vi.mock("@/features/presence/ui/PresenceBar", () => ({ PresenceBar: () => null }));
vi.mock("@/lib/trpc-client", () => ({
  trpc: {
    useUtils: () => ({ client: { deal: { board: { query: vi.fn() } } } }),
    deal: { savedFilters: { useQuery: () => ({ data: [] }) } },
    identity: { assignableUsers: { useQuery: () => ({ data: [] }) } },
    labels: { listByTarget: { useQuery: () => ({ data: [] }) } },
  },
}));

import { Board } from "./Board";
import { forgetBoardView } from "./boardViewMemory";

afterEach(() => {
  cleanup();
  forgetBoardView();
  vi.clearAllMocks();
});

const PIPE = "11111111-1111-1111-1111-111111111111";
const OPTIONS = [{ id: "r1", name: "Too expensive" }];

function renderBoard(required: boolean) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const invalidate = vi.spyOn(queryClient, "invalidateQueries");
  render(
    <QueryClientProvider client={queryClient}>
      <Board
        pipelineId={PIPE}
        selfActorId="22222222-2222-2222-2222-222222222222"
        stages={[{ id: "s1", name: "Inbox", order: 0, rottingDays: null }]}
        cards={[{ ...baseCard, id: "d1", stageId: "s1" }]}
        pipelines={[]}
        density="comfortable"
        serverNow={new Date("2026-06-01T00:00:00Z")}
        baseCurrency="USD"
        lostReasonPolicy={{ enabled: required, required, options: OPTIONS }}
      />
    </QueryClientProvider>,
  );
  return { invalidate };
}

it("opens the Mark as Lost dialog instead of closing the deal when a reason is required", async () => {
  renderBoard(true);
  fireEvent.click(screen.getByRole("button", { name: "Drop on Lost" }));
  expect(await screen.findByRole("dialog")).toHaveTextContent("Mark as Lost");
  expect(close).not.toHaveBeenCalled();
});

it("marks the dropped deal lost with the picked reason and refreshes the board", async () => {
  const { invalidate } = renderBoard(true);
  fireEvent.click(screen.getByRole("button", { name: "Drop on Lost" }));
  await screen.findByRole("dialog");
  fireEvent.click(screen.getByLabelText("Lost reason"));
  fireEvent.click(screen.getByText("Too expensive"));
  fireEvent.click(screen.getByRole("button", { name: "Mark as lost" }));
  await waitFor(() => expect(markLostAction).toHaveBeenCalledTimes(1));
  expect(markLostAction.mock.calls[0]?.[0]).toEqual({
    dealId: "d1",
    lostReasonId: "r1",
    lostReason: null,
  });
  await waitFor(() => expect(invalidate).toHaveBeenCalledWith({ queryKey: ["board", PIPE] }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
});

it("closes the deal straight away when a reason is not required", () => {
  renderBoard(false);
  fireEvent.click(screen.getByRole("button", { name: "Drop on Lost" }));
  expect(close).toHaveBeenCalledWith({
    dealId: "d1",
    status: "lost",
    expectedUpdatedAt: baseCard.updatedAt.toISOString(),
  });
  expect(screen.queryByRole("dialog")).toBeNull();
});
