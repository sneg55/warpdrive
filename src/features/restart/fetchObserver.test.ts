import { describe, expect, it, vi } from "vitest";
import { observeFetch } from "./fetchObserver";

const ORIGIN = "https://warp.example.com";

function wrap(response: Response) {
  const original = vi.fn(() => Promise.resolve(response));
  const onSuspect = vi.fn();
  const observed = observeFetch(original, ORIGIN, onSuspect);
  return { observed, original, onSuspect };
}

describe("observeFetch", () => {
  it("reports a server action that hit the proxy's bare 503", async () => {
    const t = wrap(new Response(null, { status: 503 }));
    await t.observed("/deals/1", { method: "POST" });
    expect(t.onSuspect).toHaveBeenCalledTimes(1);
  });

  it("reports a tRPC call answered with a gateway 502", async () => {
    const t = wrap(new Response("bad gateway", { status: 502 }));
    await t.observed(`${ORIGIN}/api/trpc/deals.list`);
    expect(t.onSuspect).toHaveBeenCalledTimes(1);
  });

  it("hands the caller the original response untouched", async () => {
    const res = new Response(null, { status: 504 });
    const t = wrap(res);
    await expect(t.observed("/x")).resolves.toBe(res);
  });

  it("ignores the app's own JSON 503", async () => {
    const t = wrap(
      new Response("{}", { status: 503, headers: { "content-type": "application/json" } }),
    );
    await t.observed("/api/health");
    expect(t.onSuspect).not.toHaveBeenCalled();
  });

  it("ignores another origin's outage", async () => {
    const t = wrap(new Response(null, { status: 503 }));
    await t.observed("https://s3.warp.example.com/bucket/file");
    expect(t.onSuspect).not.toHaveBeenCalled();
  });

  it("ignores ordinary answers", async () => {
    const t = wrap(new Response(null, { status: 404 }));
    await t.observed(new Request(`${ORIGIN}/missing`));
    expect(t.onSuspect).not.toHaveBeenCalled();
  });
});
