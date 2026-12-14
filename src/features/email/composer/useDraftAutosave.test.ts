// @vitest-environment jsdom
import { renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

let nextId = 0;
const saveMock = vi.fn(() => Promise.resolve({ ok: true, value: { id: `d${++nextId}` } }));
const deleteMock = vi.fn(() => Promise.resolve({ ok: true, value: { id: "d1" } }));
vi.mock("../folderActions", () => ({
  saveDraftAction: (...a: unknown[]) => saveMock(...(a as [])),
  deleteDraftAction: (...a: unknown[]) => deleteMock(...(a as [])),
}));
const saveCalls = (): unknown[][] => saveMock.mock.calls;
vi.mock("@/utils/csrfCookie", () => ({ readCsrfToken: () => "csrf" }));
const captureExceptionMock = vi.fn();
vi.mock("@/features/observability/capture", () => ({
  capture: vi.fn(),
  captureException: (...a: unknown[]) => captureExceptionMock(...(a as [])),
  currentRoute: () => "/inbox",
}));

const reportErrorMock = vi.fn();
vi.mock("@/components/shell/ActionErrorProvider", () => ({
  useActionError: () => reportErrorMock,
}));

import { useDraftAutosave } from "./useDraftAutosave";

const base = () => ({
  accountId: "acc",
  threadId: null as string | null,
  subject: "",
  body: "",
  toList: [] as string[],
  ccList: [] as string[],
  visibility: "shared" as const,
  initialDraftId: undefined as string | undefined,
  draftIdRef: { current: undefined as string | undefined },
  inFlightRef: { current: null as Promise<void> | null },
});

beforeEach(() => {
  vi.useFakeTimers();
  nextId = 0;
  saveMock.mockClear();
  deleteMock.mockClear();
  reportErrorMock.mockClear();
});
afterEach(() => vi.useRealTimers());

describe("useDraftAutosave", () => {
  it("creates on first content change then updates by the same id (debounced upsert)", async () => {
    const props = { ...base(), subject: "Hi" };
    const { rerender } = renderHook((p) => useDraftAutosave(p), { initialProps: props });
    await vi.advanceTimersByTimeAsync(1600);
    expect(saveMock).toHaveBeenCalledTimes(1);
    expect(saveCalls()[0]?.[1]).toMatchObject({
      id: undefined,
      accountId: "acc",
      subject: "Hi",
    });

    rerender({ ...props, subject: "Hi there", draftIdRef: props.draftIdRef });
    await vi.advanceTimersByTimeAsync(1600);
    expect(saveMock).toHaveBeenCalledTimes(2);
    expect(saveCalls()[1]?.[1]).toMatchObject({ id: "d1", subject: "Hi there" });
  });

  it("does not reset the debounce on a re-render that changes no tracked field", async () => {
    const props = { ...base(), subject: "Hi" };
    const { rerender } = renderHook((p) => useDraftAutosave(p), { initialProps: props });
    await vi.advanceTimersByTimeAsync(1000);
    rerender({ ...props });
    await vi.advanceTimersByTimeAsync(1000);
    expect(saveMock).toHaveBeenCalledTimes(1);
  });

  it("coalesces concurrent autosaves so one composition cannot double-INSERT", async () => {
    let release!: () => void;
    saveMock.mockImplementationOnce(
      () => new Promise((r) => (release = () => r({ ok: true, value: { id: "d1" } }))),
    );
    const props = { ...base(), subject: "Hi" };
    const { rerender } = renderHook((p) => useDraftAutosave(p), { initialProps: props });
    await vi.advanceTimersByTimeAsync(1600);
    expect(saveMock).toHaveBeenCalledTimes(1);
    rerender({ ...props, subject: "Hi there" });
    await vi.advanceTimersByTimeAsync(1600);
    expect(saveMock).toHaveBeenCalledTimes(1);
    release();
  });

  it("deletes the tracked draft when content becomes empty", async () => {
    const props = { ...base(), subject: "Hi" };
    const { rerender } = renderHook((p) => useDraftAutosave(p), { initialProps: props });
    await vi.advanceTimersByTimeAsync(1600);
    expect(saveMock).toHaveBeenCalledTimes(1);

    rerender({ ...props, subject: "", draftIdRef: props.draftIdRef });
    await vi.advanceTimersByTimeAsync(1600);
    expect(deleteMock).toHaveBeenCalledWith("csrf", { draftId: "d1" });
  });
});

describe("useDraftAutosave CRM links", () => {
  it("persists the composer's deal and person link so a resumed draft still knows its record", async () => {
    const props = { ...base(), subject: "Hi", linkDealId: "deal-1", linkPersonId: "person-1" };
    renderHook((p) => useDraftAutosave(p), { initialProps: props });
    await vi.advanceTimersByTimeAsync(1600);
    expect(saveCalls()[0]?.[1]).toMatchObject({
      linkDealId: "deal-1",
      linkPersonId: "person-1",
    });
  });

  it("sends null links for a compose with no record context", async () => {
    renderHook((p) => useDraftAutosave(p), { initialProps: { ...base(), subject: "Hi" } });
    await vi.advanceTimersByTimeAsync(1600);
    expect(saveCalls()[0]?.[1]).toMatchObject({ linkDealId: null, linkPersonId: null });
  });

  it("reports a rejected save instead of leaving an unhandled rejection behind", async () => {
    const boom = new Error("action id missing from this build");
    saveMock.mockImplementationOnce(() => Promise.reject(boom));
    const props = { ...base(), subject: "Hi" };
    renderHook((p) => useDraftAutosave(p), { initialProps: props });

    await vi.advanceTimersByTimeAsync(1600);
    await expect(props.inFlightRef.current ?? Promise.resolve()).resolves.toBeUndefined();
    expect(captureExceptionMock).toHaveBeenCalledWith(
      boom,
      expect.objectContaining({ surface: "email-draft-autosave" }),
    );
  });

  it("reports a returned mailbox denial with the whole error", async () => {
    const denied = {
      ok: false,
      error: { id: "E_PERM_001", denial: { kind: "reason", reason: "mailbox_access" } },
    };
    saveMock.mockResolvedValueOnce(denied as never);
    renderHook((p) => useDraftAutosave(p), { initialProps: { ...base(), subject: "Hi" } });
    await vi.advanceTimersByTimeAsync(1600);
    expect(reportErrorMock).toHaveBeenCalledWith(denied.error);
  });
});
