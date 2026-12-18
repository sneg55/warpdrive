// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import type { CustomFieldDef } from "@/types/customFields";

beforeAll(() => {
  Element.prototype.scrollIntoView = vi.fn();
  Element.prototype.hasPointerCapture = vi.fn();
  Element.prototype.releasePointerCapture = vi.fn();
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

vi.mock("@/utils/csrfCookie", () => ({ readCsrfToken: () => "csrf" }));
vi.stubGlobal(
  "fetch",
  vi.fn(() => Promise.resolve({ ok: true } as Response)),
);
vi.mock("@/features/import/useImportProgress", () => ({
  useImportProgress: () => ({ processed: 0, total: 0, status: null }),
}));

const BASE_BATCH = {
  status: "mapping_ready",
  headers: ["name", "grade"],
  totalRows: 1,
  validRows: 0,
  errorRows: 0,
};
const CACHE_TICK_MS = 250;
const trpcNet = vi.hoisted(() => ({
  server: { batch: null as Record<string, unknown> | null },
  cache: {
    snap: { data: null as Record<string, unknown> | null, updatedAt: 0, fetchCount: 0 },
    listeners: new Set<() => void>(),
  },
  rows: { current: [] as unknown[], listeners: new Set<() => void>() },
}));
const invalidateRows = vi.hoisted(() => vi.fn());

function setServerBatch(next: Record<string, unknown>): void {
  trpcNet.server.batch = next;
}

function resetNet(): void {
  trpcNet.server.batch = { ...BASE_BATCH };
  trpcNet.cache.snap = { data: null, updatedAt: 0, fetchCount: 0 };
  trpcNet.rows.current = [];
}

vi.mock("@/lib/trpc-client", async () => {
  const React = await import("react");
  function refetch(): void {
    trpcNet.cache.snap = {
      data: trpcNet.server.batch === null ? null : { ...trpcNet.server.batch },
      updatedAt: Date.now(),
      fetchCount: trpcNet.cache.snap.fetchCount + 1,
    };
    for (const l of trpcNet.cache.listeners) l();
  }
  function useExternal<T>(store: { current: T; listeners: Set<() => void> }): T {
    return React.useSyncExternalStore(
      (onStoreChange: () => void) => {
        store.listeners.add(onStoreChange);
        return () => {
          store.listeners.delete(onStoreChange);
        };
      },
      () => store.current,
    );
  }
  function useGetBatch(
    _batchId: string,
    options?: {
      staleTime?: number;
      refetchInterval?: (q: { state: { data: unknown } }) => number | false;
    },
  ): { data: Record<string, unknown> | null; isFetchedAfterMount: boolean } {
    const [initialOptions] = React.useState(options);
    const [mountedFetchCount] = React.useState(() => trpcNet.cache.snap.fetchCount);
    const snap = React.useSyncExternalStore(
      (onStoreChange: () => void) => {
        trpcNet.cache.listeners.add(onStoreChange);
        return () => {
          trpcNet.cache.listeners.delete(onStoreChange);
        };
      },
      () => trpcNet.cache.snap,
    );
    React.useEffect(() => {
      const mustRefetch =
        trpcNet.cache.snap.data === null || (initialOptions?.staleTime ?? 30_000) === 0;
      const t = mustRefetch ? setTimeout(refetch, 0) : undefined;
      const iv = setInterval(() => {
        const ms =
          initialOptions?.refetchInterval?.({ state: { data: trpcNet.cache.snap.data } }) ?? false;
        if (ms !== false) refetch();
      }, CACHE_TICK_MS);
      return () => {
        if (t !== undefined) clearTimeout(t);
        clearInterval(iv);
      };
    }, [initialOptions]);
    return {
      data: snap.data,
      isFetchedAfterMount: snap.fetchCount > mountedFetchCount,
    };
  }
  return {
    trpc: {
      useUtils: () => ({ import: { listRows: { invalidate: invalidateRows } } }),
      import: {
        getBatch: { useQuery: useGetBatch },
        listRows: { useQuery: () => ({ data: useExternal(trpcNet.rows) }) },
        getResult: { useQuery: () => ({ data: undefined }) },
      },
    },
  };
});

function setRows(next: unknown[]): void {
  trpcNet.rows.current = next;
  for (const l of trpcNet.rows.listeners) l();
}

type Res<T> = { ok: true; value: T } | { ok: false; error: ClientError };
type ActionFn<T> = (input: unknown, csrf: unknown) => Promise<Res<T>>;
const actions = vi.hoisted(() => ({
  requestImportUploadAction: vi.fn<
    ActionFn<{ batchId: string; post: { url: string; fields: Record<string, string> } }>
  >(() =>
    Promise.resolve({
      ok: true,
      value: { batchId: "b1", post: { url: "http://garage", fields: {} } },
    }),
  ),
  confirmImportUploadAction: vi.fn<ActionFn<{ batchId: string }>>(() =>
    Promise.resolve({ ok: true, value: { batchId: "b1" } }),
  ),
  setMappingAction: vi.fn<ActionFn<{ batchId: string }>>(() =>
    Promise.resolve({ ok: true, value: { batchId: "b1" } }),
  ),
  commitBatchAction: vi.fn<ActionFn<{ imported: number; skipped: number; invalid: number }>>(() =>
    Promise.resolve({ ok: true, value: { imported: 0, skipped: 0, invalid: 0 } }),
  ),
}));
vi.mock("@/features/import/actions", () => actions);

import { ERROR_IDS } from "@/constants/errorIds";
import type { ClientError } from "@/types/actionResult";
import { ImportWizard } from "./ImportWizard";

beforeEach(() => {
  resetNet();
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  resetNet();
});

it("uploads via the presign handshake, then advances to the map step", async () => {
  render(
    <ImportWizard personDefs={[]} orgDefs={[]} dealDefs={[]} activityDefs={[]} leadDefs={[]} />,
  );
  const file = new File(["name\nJane\n"], "c.csv", { type: "text/csv" });
  fireEvent.change(screen.getByLabelText("CSV file", { selector: "input[type=file]" }), {
    target: { files: [file] },
  });

  await waitFor(() => expect(actions.requestImportUploadAction).toHaveBeenCalledOnce());
  expect(actions.confirmImportUploadAction).toHaveBeenCalledWith("b1", "csrf");
  await waitFor(() => expect(screen.getByLabelText("Maps to: name")).toBeInTheDocument());
});

it("surfaces an error banner when the upload request fails", async () => {
  actions.requestImportUploadAction.mockResolvedValueOnce({
    ok: false,
    error: { id: ERROR_IDS.PERM_DENIED },
  });
  render(
    <ImportWizard personDefs={[]} orgDefs={[]} dealDefs={[]} activityDefs={[]} leadDefs={[]} />,
  );
  const file = new File(["name\nJane\n"], "c.csv", { type: "text/csv" });
  fireEvent.change(screen.getByLabelText("CSV file", { selector: "input[type=file]" }), {
    target: { files: [file] },
  });
  await waitFor(() => expect(screen.getByRole("alert")).toBeInTheDocument());
});

const gradeDef: CustomFieldDef = {
  id: "cf",
  targetEntity: "lead",
  type: "text",
  name: "Grade",
  key: "grade",
  options: [],
  isRequired: false,
  isImportant: false,
  showInAddForm: false,
  order: 0,
  archivedAt: null,
};

it("offers a lead custom field in the map step when the target is lead", async () => {
  render(
    <ImportWizard
      personDefs={[]}
      orgDefs={[]}
      dealDefs={[]}
      activityDefs={[]}
      leadDefs={[gradeDef]}
    />,
  );
  fireEvent.click(screen.getByLabelText("Leads"));
  const file = new File(["grade\nA\n"], "c.csv", { type: "text/csv" });
  fireEvent.change(screen.getByLabelText("CSV file", { selector: "input[type=file]" }), {
    target: { files: [file] },
  });

  await waitFor(() => expect(screen.getByLabelText("Maps to: grade")).toBeInTheDocument());
  fireEvent.click(screen.getByLabelText("Maps to: grade"));
  expect(screen.getByRole("option", { name: "Grade" })).toBeInTheDocument();
});

it("seeds the map step from label suggestions for a csv source", async () => {
  render(
    <ImportWizard personDefs={[]} orgDefs={[]} dealDefs={[]} activityDefs={[]} leadDefs={[]} />,
  );
  fireEvent.click(screen.getByLabelText("People"));
  const file = new File(["name\nJane\n"], "c.csv", { type: "text/csv" });
  fireEvent.change(screen.getByLabelText("CSV file", { selector: "input[type=file]" }), {
    target: { files: [file] },
  });
  await waitFor(() =>
    expect(screen.getByLabelText("Maps to: name")).toHaveTextContent("Person[Name] *"),
  );
});

it("creates a pipedrive batch and gates Continue on the Pipedrive ID", async () => {
  render(
    <ImportWizard personDefs={[]} orgDefs={[]} dealDefs={[]} activityDefs={[]} leadDefs={[]} />,
  );
  fireEvent.click(screen.getByRole("radio", { name: "Pipedrive export" }));
  fireEvent.click(screen.getByLabelText("People"));
  const file = new File(["name\nJane\n"], "c.csv", { type: "text/csv" });
  fireEvent.change(screen.getByLabelText("CSV file", { selector: "input[type=file]" }), {
    target: { files: [file] },
  });
  await waitFor(() =>
    expect(actions.requestImportUploadAction).toHaveBeenCalledWith(
      expect.objectContaining({ source: "pipedrive" }),
      "csrf",
    ),
  );
  await waitFor(() =>
    expect(screen.getByLabelText("Maps to: name")).toHaveTextContent("Person[Name] *"),
  );
  expect(screen.getByRole("button", { name: "Continue" })).toBeDisabled();
});

it("returns from preview to the map step and re-saves a refined mapping", async () => {
  setServerBatch({
    status: "mapping_ready",
    headers: ["name"],
    totalRows: 14,
    validRows: 0,
    errorRows: 0,
  });
  actions.setMappingAction.mockImplementation(() => {
    setServerBatch({
      status: "validating",
      headers: ["name"],
      totalRows: 14,
      validRows: 0,
      errorRows: 0,
    });
    return Promise.resolve({ ok: true, value: { batchId: "b1" } });
  });
  render(
    <ImportWizard personDefs={[]} orgDefs={[]} dealDefs={[]} activityDefs={[]} leadDefs={[]} />,
  );
  fireEvent.click(screen.getByLabelText("People"));
  const file = new File(["name\nJane\n"], "c.csv", { type: "text/csv" });
  fireEvent.change(screen.getByLabelText("CSV file", { selector: "input[type=file]" }), {
    target: { files: [file] },
  });

  await screen.findByLabelText("Maps to: name");
  expect(await screen.findByText("Person[Name] *")).toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", { name: "Continue" }));
  await waitFor(() => expect(actions.setMappingAction).toHaveBeenCalledTimes(1));
  setServerBatch({
    status: "ready",
    headers: ["name"],
    totalRows: 14,
    validRows: 4,
    errorRows: 10,
  });
  setRows([
    {
      id: "r5",
      rowNumber: 5,
      status: "invalid",
      errors: [
        { field: "durationMinutes", message: "Invalid input: expected number, received NaN" },
      ],
    },
    {
      id: "r10",
      rowNumber: 10,
      status: "invalid",
      errors: [
        { field: "durationMinutes", message: "Invalid input: expected number, received NaN" },
      ],
    },
  ]);

  expect(await screen.findByText("4 valid", undefined, { timeout: 3000 })).toBeInTheDocument();
  expect(screen.getByText("10 with errors")).toBeInTheDocument();
  expect(screen.getAllByText(/durationMinutes/)).toHaveLength(2);

  fireEvent.click(screen.getByRole("button", { name: "Back to Map columns" }));
  const select = await screen.findByLabelText("Maps to: name");
  expect(select).toHaveTextContent("Person[Name] *");

  fireEvent.click(select);
  fireEvent.click(await screen.findByRole("option", { name: "Person[First name]" }));
  expect(screen.getByLabelText("Maps to: name")).toHaveTextContent("Person[First name]");

  fireEvent.click(screen.getByRole("button", { name: "Continue" }));
  await waitFor(() => expect(actions.setMappingAction).toHaveBeenCalledTimes(2));
  const secondInput = actions.setMappingAction.mock.calls.at(1)?.[0] as
    | {
        batchId: string;
        mapping: { columns: Record<string, { field: string; isCustom: boolean }> };
      }
    | undefined;
  expect(secondInput).toBeDefined();
  expect(secondInput?.batchId).toBe("b1");
  expect(secondInput?.mapping.columns.name).toMatchObject({ field: "firstName", isCustom: false });

  setServerBatch({
    status: "ready",
    headers: ["name"],
    totalRows: 14,
    validRows: 14,
    errorRows: 0,
  });
  setRows([]);
  expect(await screen.findByText("14 valid", undefined, { timeout: 3000 })).toBeInTheDocument();
  expect(screen.queryByText(/with errors/)).not.toBeInTheDocument();
  expect(invalidateRows).toHaveBeenCalledTimes(2);
});
