// @vitest-environment jsdom
import { QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import type React from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { makeQueryClient } from "@/lib/queryClient";
import { NINE, networkDown, slotsAnswer, stubApi } from "./publicPageTestKit";
import { usePublicSlots } from "./usePublicSlots";

const JANUARY = { from: "2030-01-01T00:00:00.000Z", to: "2030-02-01T00:00:00.000Z" };
const FEBRUARY = { from: "2030-02-01T00:00:00.000Z", to: "2030-03-01T00:00:00.000Z" };

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function start() {
  const client = makeQueryClient();
  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return renderHook(
    (range: typeof JANUARY) => usePublicSlots({ basePath: "/api/booking/x", range, enabled: true }),
    { wrapper, initialProps: JANUARY },
  );
}

it("reuses a month already seen for 60 seconds, then asks again", async () => {
  const api = stubApi({ slots: slotsAnswer([NINE]) });
  const { result, rerender } = start();
  await waitFor(() => expect(result.current.data).toEqual({ ok: true, value: [NINE] }));
  rerender(FEBRUARY);
  await waitFor(() => expect(api.reads()).toHaveLength(2));
  vi.setSystemTime(Date.now() + 59_000);
  rerender(JANUARY);
  await act(() => Promise.resolve());
  expect(api.reads()).toHaveLength(2);
  rerender(FEBRUARY);
  vi.setSystemTime(Date.now() + 2_000);
  rerender(JANUARY);
  await waitFor(() => expect(api.reads().at(-1)?.query).toEqual(JANUARY));
});

it("does not reuse a failed answer", async () => {
  const api = stubApi({ slots: networkDown });
  const { result, rerender } = start();
  await waitFor(() => expect(result.current.data?.ok).toBe(false));
  api.answers.slots = slotsAnswer([NINE]);
  rerender(FEBRUARY);
  await waitFor(() => expect(result.current.data?.ok).toBe(true));
  rerender(JANUARY);
  await waitFor(() => expect(result.current.data).toEqual({ ok: true, value: [NINE] }));
});
