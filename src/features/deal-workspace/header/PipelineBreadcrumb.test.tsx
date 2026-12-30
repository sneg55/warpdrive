// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, expect, it, vi } from "vitest";
import { ERROR_IDS } from "@/constants/errorIds";
import { stubRadixDom } from "@/test/radixDom";
import { DealActionErrorProvider } from "../DealActionErrorProvider";

const { changeStageAction, refresh, invalidateHistory, invalidateQueries, pipelineList } =
  vi.hoisted(() => ({
    changeStageAction: vi.fn(),
    refresh: vi.fn(),
    invalidateHistory: vi.fn(),
    invalidateQueries: vi.fn(),
    pipelineList: vi.fn(),
  }));
vi.mock("@/features/deal-workspace/actions", () => ({ changeStageAction }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh }),
  unstable_isUnrecognizedActionError: () => false,
}));
vi.mock("@/utils/csrfCookie", () => ({ readCsrfToken: () => "csrf" }));
vi.mock("@tanstack/react-query", () => ({ useQueryClient: () => ({ invalidateQueries }) }));
vi.mock("@/lib/trpc-client", () => ({
  trpc: {
    useUtils: () => ({ collaboration: { listChangeLog: { invalidate: invalidateHistory } } }),
    pipeline: { list: { useQuery: pipelineList } },
  },
}));

import { PipelineBreadcrumb } from "./PipelineBreadcrumb";

const PIPELINES = [
  { id: "p1", name: "Sales", stages: [{ id: "s1", name: "Proposal" }] },
  { id: "p2", name: "Onboarding", stages: [{ id: "o1", name: "Kickoff" }] },
];

beforeAll(stubRadixDom);
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function open(): void {
  pipelineList.mockReturnValue({ data: PIPELINES, isError: false });
  render(
    <DealActionErrorProvider>
      <PipelineBreadcrumb
        dealId="d1"
        expectedUpdatedAt="2026-07-02T00:00:00.000Z"
        pipelineId="p1"
        pipelineName="Sales"
        stageId="s1"
        currentStageName="Proposal"
      />
    </DealActionErrorProvider>,
  );
  fireEvent.click(
    screen.getByRole("button", { name: "Sales, Proposal. Change pipeline or stage" }),
  );
}

function moveToOnboarding(): void {
  fireEvent.click(screen.getByRole("combobox", { name: "Pipeline" }));
  fireEvent.click(screen.getByRole("option", { name: "Onboarding" }));
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
}

it("moves the deal to the picked pipeline and stage, then refreshes page, history and boards", async () => {
  changeStageAction.mockResolvedValue({ ok: true, deal: { id: "d1", updatedAt: "x" } });
  open();
  moveToOnboarding();

  await waitFor(() => expect(refresh).toHaveBeenCalled());
  expect(changeStageAction).toHaveBeenCalledWith(
    {
      dealId: "d1",
      expectedUpdatedAt: "2026-07-02T00:00:00.000Z",
      toPipelineId: "p2",
      toStageId: "o1",
    },
    "csrf",
  );
  expect(invalidateHistory).toHaveBeenCalledWith({ entityType: "deal", entityId: "d1" });
  expect(invalidateQueries).toHaveBeenCalledWith({ queryKey: ["board"] });
  expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
});

it("says why a refused move did not happen", async () => {
  changeStageAction.mockResolvedValue({ ok: false, error: { id: ERROR_IDS.PIPELINE_NOT_FOUND } });
  open();
  moveToOnboarding();

  expect(await screen.findByText("That pipeline isn't available")).toBeInTheDocument();
  expect(refresh).not.toHaveBeenCalled();
});

it("moves nothing when the picker is cancelled", () => {
  open();
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
  expect(changeStageAction).not.toHaveBeenCalled();
  expect(screen.queryByRole("combobox", { name: "Pipeline" })).toBeNull();
});

it("says so when the pipelines cannot be loaded", () => {
  pipelineList.mockReturnValue({ data: undefined, isError: true });
  render(
    <PipelineBreadcrumb
      dealId="d1"
      expectedUpdatedAt="2026-07-02T00:00:00.000Z"
      pipelineId="p1"
      pipelineName="Sales"
      stageId="s1"
      currentStageName="Proposal"
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: /Change pipeline or stage/ }));
  expect(screen.getByRole("alert")).toHaveTextContent("Couldn't load the pipelines");
});
