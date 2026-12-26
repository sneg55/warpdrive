// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => {
  cleanup();
  forgetBoardView();
  vi.clearAllMocks();
});

const { refresh, reportError, bulkOwnerAction, invalidateQueries } = vi.hoisted(() => ({
  refresh: vi.fn(),
  reportError: vi.fn(),
  bulkOwnerAction: vi.fn(),
  invalidateQueries: vi.fn(),
}));

vi.mock("@tanstack/react-query", () => ({
  useQuery: (opts: { initialData: unknown }) => ({ data: opts.initialData }),
  useQueryClient: () => ({ invalidateQueries }),
  keepPreviousData: Symbol("keepPreviousData"),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh }),
  usePathname: () => "/pipeline/p/list",
  unstable_isUnrecognizedActionError: () => false,
}));
vi.mock("@/components/shell/ActionErrorProvider", () => ({
  useActionError: () => reportError,
}));
vi.mock("@/lib/trpc-client", () => ({
  trpc: {
    useUtils: () => ({ client: {} }),
    identity: { assignableUsers: { useQuery: () => ({ data: [{ id: "u2", name: "Ben" }] }) } },
    labels: {
      listByTarget: { useQuery: () => ({ data: [] }) },
      appliedNames: { useQuery: () => ({ data: [] }) },
    },
  },
}));
vi.mock("@/utils/csrfCookie", () => ({ readCsrfToken: () => "csrf" }));
vi.mock("@/features/identity/preferencesActions", () => ({
  setColumnViewAction: vi.fn(),
  setBoardViewAction: () => Promise.resolve({ ok: true }),
}));
vi.mock("./bulkOwnerAction", () => ({ bulkOwnerAction }));

let listProps: DealListProps | undefined;
vi.mock("./DealList", () => ({
  DealList: (p: DealListProps) => {
    listProps = p;
    return <div data-testid="deal-list" />;
  },
}));
vi.mock("./BoardToolbar", () => ({ BoardToolbar: () => null }));
vi.mock("./BoardFilterControl", () => ({ BoardFilterControl: () => null }));
vi.mock("./BoardSortControl", () => ({ BoardSortControl: () => null }));
vi.mock("./NewDealButton", () => ({ NewDealButton: () => null }));

import { ERROR_IDS } from "@/constants/errorIds";
import { forgetBoardView } from "./boardViewMemory";
import type { BulkOwnerRow } from "./bulkChangeOwner";
import { BULK_OWNER_FAILURE } from "./bulkOwnerCopy";
import type { DealListProps } from "./DealList";
import { DealListClient } from "./DealListClient";
import { DEAL_LIST_QUERY_ROOT } from "./dealListQueryKey";

const row = {
  id: "d1",
  title: "Acme renewal",
  value: "25000.00",
  stageId: "s1",
  boardPosition: "1",
  ownerId: "u1",
  personId: null,
  orgId: null,
  ownerName: "User A",
  orgName: "Acme Inc",
  nextActivityAt: null,
  lastActivityAt: null,
  stageEnteredAt: new Date("2026-06-24T00:00:00Z"),
  updatedAt: "2026-06-24T00:00:00Z",
  customFields: {},
};

const initial = {
  pipelineId: "p1",
  stages: [
    { id: "s1", name: "Qualified" },
    { id: "s2", name: "Proposal" },
  ],
  pipelines: [{ id: "p1", name: "Sales", stages: [{ id: "s1", name: "Qualified" }] }],
  rows: [row, { ...row, id: "d2" }],
  total: 2,
  totalValue: "50000.00",
  baseCurrency: "USD",
  canChangeOwner: true,
};

function answer(...outcomes: BulkOwnerRow["outcome"][]): void {
  const rows = outcomes.map((outcome, i) => ({ dealId: `d${i + 1}`, outcome }));
  bulkOwnerAction.mockResolvedValue({ ok: true, rows });
}

async function changeOwner(): Promise<boolean | undefined> {
  render(<DealListClient initial={initial} />);
  return listProps?.onBulkOwner?.(["d1", "d2"], "u2");
}

describe("DealListClient bulk owner wiring", () => {
  it("sends the selected ids and the new owner, then reloads the list", async () => {
    answer("changed", "changed");

    expect(await changeOwner()).toBe(true);

    expect(bulkOwnerAction).toHaveBeenCalledWith({ dealIds: ["d1", "d2"], ownerId: "u2" }, "csrf");
    expect(invalidateQueries).toHaveBeenCalledWith({ queryKey: [DEAL_LIST_QUERY_ROOT] });
    expect(refresh).toHaveBeenCalled();
    expect(reportError).not.toHaveBeenCalled();
  });

  it.each([
    "skipped",
    "not_found",
  ] as const)("says that not every deal changed when one is %s", async (outcome) => {
    answer("changed", outcome);

    expect(await changeOwner()).toBe(true);

    expect(reportError).toHaveBeenCalledWith(ERROR_IDS.DEAL_BULK_OWNER_PARTIAL);
    expect(refresh).toHaveBeenCalled();
  });

  it("says that no deal changed, and keeps the selection, when all were refused", async () => {
    answer("skipped", "not_found");

    expect(await changeOwner()).toBe(false);

    expect(reportError).toHaveBeenCalledWith(ERROR_IDS.DEAL_BULK_OWNER_NONE);
  });

  it("does not warn about deals the new owner already had", async () => {
    answer("changed", "unchanged");

    expect(await changeOwner()).toBe(true);

    expect(reportError).not.toHaveBeenCalled();
  });

  it("reports a refused request and leaves the list alone", async () => {
    const error = { id: ERROR_IDS.USER_NOT_FOUND };
    bulkOwnerAction.mockResolvedValue({ ok: false, error });

    expect(await changeOwner()).toBe(false);

    expect(reportError).toHaveBeenCalledWith(error, BULK_OWNER_FAILURE);
    expect(invalidateQueries).not.toHaveBeenCalled();
  });

  it("reports a request that never got an answer", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    bulkOwnerAction.mockRejectedValue(new TypeError("Failed to fetch"));

    expect(await changeOwner()).toBe(false);

    expect(reportError).toHaveBeenCalledWith(
      { id: ERROR_IDS.UI_ACTION_UNCONFIRMED },
      BULK_OWNER_FAILURE,
    );
  });

  it("offers the new owners on both the list and the archive", () => {
    for (const variant of ["list", "archived"] as const) {
      render(<DealListClient initial={initial} variant={variant} />);
      expect(listProps?.assignableUsers).toEqual([{ id: "u2", name: "Ben" }]);
      expect(listProps?.onBulkOwner).toBeDefined();
    }
  });

  it("passes no owner handler to someone who may not change any owner", () => {
    render(<DealListClient initial={{ ...initial, canChangeOwner: false }} />);

    expect(listProps?.onBulkOwner).toBeUndefined();
  });
});
