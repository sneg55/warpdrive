// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeAll, expect, it, vi } from "vitest";
import { ActionErrorProvider } from "@/components/shell/ActionErrorProvider";
import { ERROR_IDS } from "@/constants/errorIds";
import { stubRadixDom } from "@/test/radixDom";
import { baseCard } from "./dealCardTestFixture";
import type { MoveResult } from "./moveAction";

beforeAll(stubRadixDom);

type DropEvent = { active: { id: string }; over: { id: string } | null };
vi.mock("@dnd-kit/core", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  DndContext: ({
    children,
    onDragEnd,
  }: {
    children?: ReactNode;
    onDragEnd?: (event: DropEvent) => void;
  }) => (
    <div>
      <button
        type="button"
        onClick={() => onDragEnd?.({ active: { id: "d1" }, over: { id: "deal-zone-move" } })}
      >
        Drop on Move to
      </button>
      {children}
    </div>
  ),
  DragOverlay: () => null,
}));
vi.mock("./BoardStages", () => ({
  BoardStages: ({ sortedByStage }: { sortedByStage: Map<string, { id: string }[]> }) => (
    <output aria-label="cards">
      {JSON.stringify([...sortedByStage.values()].flat().map((c) => c.id))}
    </output>
  ),
}));
vi.mock("./BoardToolbar", () => ({ BoardToolbar: () => null }));
vi.mock("./useBoardRealtime", () => ({ useBoardRealtime: () => {} }));
const moveDealAction = vi.hoisted(() => vi.fn<() => Promise<MoveResult>>());
vi.mock("./moveAction", () => ({ moveDealAction }));
vi.mock("@/utils/csrfCookie", () => ({ readCsrfToken: () => "csrf" }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {} }),
  usePathname: () => "/pipeline",
  unstable_isUnrecognizedActionError: () => false,
}));
vi.mock("@/lib/trpc-client", () => ({
  trpc: {
    useUtils: () => ({
      client: { deal: { board: { query: () => Promise.resolve({ cards: [] }) } } },
    }),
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

const SALES = "11111111-1111-4111-8111-111111111111";
const ONBOARDING = "33333333-3333-4333-8333-333333333333";
const STAGES = [
  { id: "s1", name: "Lead", order: 0, rottingDays: null },
  { id: "s2", name: "Proposal", order: 1, rottingDays: null },
];

function dropOnMoveTo() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const invalidate = vi.spyOn(queryClient, "invalidateQueries").mockResolvedValue();
  render(
    <QueryClientProvider client={queryClient}>
      <ActionErrorProvider>
        <Board
          pipelineId={SALES}
          selfActorId="22222222-2222-4222-8222-222222222222"
          stages={STAGES}
          cards={[{ ...baseCard, id: "d1", stageId: "s1" }]}
          pipelines={[
            { id: SALES, name: "Sales", stages: STAGES },
            { id: ONBOARDING, name: "Onboarding", stages: [{ id: "o1", name: "Kickoff" }] },
          ]}
          density="comfortable"
          serverNow={new Date("2026-06-01T00:00:00Z")}
          baseCurrency="USD"
        />
      </ActionErrorProvider>
    </QueryClientProvider>,
  );
  fireEvent.click(screen.getByRole("button", { name: "Drop on Move to" }));
  return { invalidate };
}

function pickOnboardingAndSave(): void {
  fireEvent.click(screen.getByRole("combobox", { name: "Pipeline" }));
  fireEvent.click(screen.getByRole("option", { name: "Onboarding" }));
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
}

const cards = () => screen.getByLabelText("cards").textContent;
const MOVE = {
  dealId: "d1",
  beforePosition: null,
  afterPosition: null,
  expectedUpdatedAt: baseCard.updatedAt.toISOString(),
};

it("moves the card off this board and refreshes both boards", async () => {
  moveDealAction.mockResolvedValue({ ok: true, deal: { id: "d1", updatedAt: "x" } });
  const { invalidate } = dropOnMoveTo();
  expect(screen.getByRole("dialog")).toHaveTextContent("Acme renewal");
  expect(cards()).toBe('["d1"]');

  pickOnboardingAndSave();

  await waitFor(() => expect(cards()).toBe("[]"));
  expect(moveDealAction).toHaveBeenCalledWith(
    { ...MOVE, toStageId: "o1", toPipelineId: ONBOARDING },
    "csrf",
  );
  await waitFor(() => expect(invalidate).toHaveBeenCalledWith({ queryKey: ["board", ONBOARDING] }));
  expect(invalidate).toHaveBeenCalledWith({ queryKey: ["board", SALES] });
  expect(screen.queryByRole("dialog")).toBeNull();
});

it("puts the card back and says why when the other pipeline is refused", async () => {
  moveDealAction.mockResolvedValue({ ok: false, error: { id: ERROR_IDS.PIPELINE_NOT_FOUND } });
  dropOnMoveTo();

  pickOnboardingAndSave();

  expect(await screen.findByText("That pipeline isn't available")).toBeInTheDocument();
  expect(cards()).toBe('["d1"]');
});

it("puts the card back and says so when the move got no answer", async () => {
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  moveDealAction.mockRejectedValue(new TypeError("Failed to fetch"));
  dropOnMoveTo();

  pickOnboardingAndSave();

  expect(await screen.findByText("We could not confirm that change")).toBeInTheDocument();
  expect(cards()).toBe('["d1"]');
});

it("keeps a move inside the pipeline an ordinary stage move", async () => {
  moveDealAction.mockResolvedValue({ ok: true, deal: { id: "d1", updatedAt: "x" } });
  dropOnMoveTo();

  fireEvent.click(screen.getByRole("radio", { name: "Proposal" }));
  fireEvent.click(screen.getByRole("button", { name: "Save" }));

  await waitFor(() =>
    expect(moveDealAction).toHaveBeenCalledWith({ ...MOVE, toStageId: "s2" }, "csrf"),
  );
  expect(cards()).toBe('["d1"]');
});
