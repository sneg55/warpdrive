// @vitest-environment node

import { beforeEach, describe, expect, test, vi } from "vitest";
import { ERROR_IDS } from "@/constants/errorIds";
import type { PermissionFlagKey } from "@/constants/permissionFlags";
import { CSRF_COOKIE } from "@/features/auth/csrf";

const headerStore = new Map<string, string>();
const cookieStore = new Map<string, string>();

vi.mock("next/headers", () => ({
  headers: () => Promise.resolve({ get: (k: string) => headerStore.get(k.toLowerCase()) ?? null }),
  cookies: () =>
    Promise.resolve({
      get: (k: string) => {
        const value = cookieStore.get(k);
        return value === undefined ? undefined : { value };
      },
    }),
}));

vi.mock("@/db/client", () => ({ db: {} }));

const context = vi.hoisted(() => ({ createContext: vi.fn() }));
vi.mock("@/server/trpc/context", () => context);

const helpers = vi.hoisted(() => ({ loadOwnedBatch: vi.fn() }));
vi.mock("./batchHelpers", () => helpers);

const batch = vi.hoisted(() => ({
  setMapping: vi.fn(() =>
    Promise.resolve({
      ok: true as const,
      value: { batchId: "00000000-0000-4000-8000-000000000000" },
    }),
  ),
}));
vi.mock("./batch", () => batch);

const jobs = vi.hoisted(() => ({ enqueueValidateJob: vi.fn(() => Promise.resolve()) }));
vi.mock("./validateJob", () => jobs);
vi.mock("./commitJob", () => ({ enqueueCommitJob: vi.fn(() => Promise.resolve()) }));
vi.mock("./undoJob", () => ({ enqueueUndoJob: vi.fn(() => Promise.resolve()) }));
vi.mock("./upload", () => ({
  requestImportUpload: vi.fn(),
  confirmImportUpload: vi.fn(),
}));
vi.mock("@/features/files/storage", () => ({ makeStorageClient: vi.fn(() => ({})) }));

import type { ImportBatch } from "@/db/schema";
import { setMappingAction } from "./actions";

const VALID_TOKEN = "csrf-test-token";
const BATCH_ID = "00000000-0000-4000-8000-000000000000";
const MAPPING = {
  dedupMode: "skip" as const,
  columns: { Name: { field: "name", isCustom: false, key: "" } },
  options: { rowNoteFromUnmapped: false, createMissingStages: false },
};

function setSameOrigin(): void {
  headerStore.set("origin", "https://app.example.com");
  headerStore.set("sec-fetch-site", "same-origin");
  cookieStore.set(CSRF_COOKIE, VALID_TOKEN);
}

function asActor(type: "admin" | "regular"): void {
  context.createContext.mockResolvedValue({
    actor: {
      id: "u1",
      type,
      isActive: true,
      groupIds: new Set<string>(),
      flags: new Set<PermissionFlagKey>(),
    },
    session: null,
    db: {},
  });
}

function ownedBatch(status: string): void {
  const value: ImportBatch = {
    id: BATCH_ID,
    targetEntity: "person",
    filename: "people.csv",
    source: "csv",
    s3Key: null,
    columnMapping: {},
    status: status as ImportBatch["status"],
    totalRows: 1,
    validRows: 0,
    importedRows: 0,
    errorRows: 0,
    processedRows: 0,
    headers: ["Name"],
    previewRows: [],
    undoneAt: null,
    createdBy: "u1",
    createdAt: new Date(),
    updatedAt: new Date(),
  };
  helpers.loadOwnedBatch.mockResolvedValue({ ok: true as const, value });
}

beforeEach(() => {
  headerStore.clear();
  cookieStore.clear();
  vi.clearAllMocks();
  asActor("admin");
});

describe("status gate", () => {
  test("accepts a mapping for a mapping_ready batch", async () => {
    setSameOrigin();
    ownedBatch("mapping_ready");
    const r = await setMappingAction({ batchId: BATCH_ID, mapping: MAPPING }, VALID_TOKEN);
    expect(r.ok).toBe(true);
    expect(batch.setMapping).toHaveBeenCalledOnce();
    expect(jobs.enqueueValidateJob).toHaveBeenCalledWith(BATCH_ID, expect.any(AbortSignal));
  });

  test("accepts a mapping for a ready batch and re-enqueues validation", async () => {
    setSameOrigin();
    ownedBatch("ready");
    const r = await setMappingAction({ batchId: BATCH_ID, mapping: MAPPING }, VALID_TOKEN);
    expect(r.ok).toBe(true);
    expect(batch.setMapping).toHaveBeenCalledOnce();
    expect(jobs.enqueueValidateJob).toHaveBeenCalledWith(BATCH_ID, expect.any(AbortSignal));
  });

  test("rejects a mapping for a batch that is validating", async () => {
    setSameOrigin();
    ownedBatch("validating");
    const r = await setMappingAction({ batchId: BATCH_ID, mapping: MAPPING }, VALID_TOKEN);
    expect(r.ok).toBe(false);
    if (r.ok === false) expect(r.error.id).toBe("E_IMPORT_007");
    expect(batch.setMapping).not.toHaveBeenCalled();
    expect(jobs.enqueueValidateJob).not.toHaveBeenCalled();
  });

  test("rejects a mapping for a batch that is importing", async () => {
    setSameOrigin();
    ownedBatch("importing");
    const r = await setMappingAction({ batchId: BATCH_ID, mapping: MAPPING }, VALID_TOKEN);
    expect(r.ok).toBe(false);
    if (r.ok === false) expect(r.error.id).toBe("E_IMPORT_007");
    expect(batch.setMapping).not.toHaveBeenCalled();
  });

  test("rejects a mapping for a batch in a terminal state", async () => {
    setSameOrigin();
    ownedBatch("completed");
    const r = await setMappingAction({ batchId: BATCH_ID, mapping: MAPPING }, VALID_TOKEN);
    expect(r.ok).toBe(false);
    if (r.ok === false) expect(r.error.id).toBe("E_IMPORT_007");
    expect(batch.setMapping).not.toHaveBeenCalled();
  });
});

describe("gates", () => {
  test("a regular user without the import flag is rejected before the status check", async () => {
    setSameOrigin();
    asActor("regular");
    const r = await setMappingAction({ batchId: BATCH_ID, mapping: MAPPING }, VALID_TOKEN);
    expect(r.ok).toBe(false);
    if (r.ok === false) expect(r.error.id).toBe("E_PERM_001");
    expect(helpers.loadOwnedBatch).not.toHaveBeenCalled();
  });

  test("a missing csrf token stops an admin too", async () => {
    const r = await setMappingAction({ batchId: BATCH_ID, mapping: MAPPING }, null);
    expect(r.ok).toBe(false);
    if (r.ok === false) expect(r.error.id).toBe(ERROR_IDS.AUTH_CSRF);
    expect(helpers.loadOwnedBatch).not.toHaveBeenCalled();
  });
});
