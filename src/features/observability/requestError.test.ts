import { afterEach, expect, it, vi } from "vitest";

const { captureServerErrorFn } = vi.hoisted(() => ({ captureServerErrorFn: vi.fn() }));
vi.mock("./server", () => ({ captureServerError: captureServerErrorFn }));

import { captureRequestError } from "./requestError";

afterEach(() => vi.clearAllMocks());

const renderContext = {
  routerKind: "App Router",
  routePath: "/deals/[id]",
  routeType: "render",
  renderSource: "react-server-components",
  revalidateReason: undefined,
} as const;

it("captures a server render error with its digest so it joins the client crash event", () => {
  const error = Object.assign(new Error("db timeout"), { digest: "3827087268" });
  captureRequestError(error, { path: "/deals/abc", method: "GET", headers: {} }, renderContext);
  expect(captureServerErrorFn).toHaveBeenCalledWith(null, error, {
    route: "/deals/[id]",
    kind: "server.render",
    renderSource: "react-server-components",
    digest: "3827087268",
  });
});

it("reports the route pattern and never the requested path", () => {
  captureRequestError(
    new Error("x"),
    { path: "/deals/abc?q=jane@acme.com", method: "GET", headers: {} },
    renderContext,
  );
  expect(JSON.stringify(captureServerErrorFn.mock.calls)).not.toContain("abc");
});

it.each([
  "/booking/secret-token",
  "/book/secret-token?day=1",
])("captures nothing for the public booking page %s", (path) => {
  captureRequestError(new Error("x"), { path, method: "GET", headers: {} }, renderContext);
  expect(captureServerErrorFn).not.toHaveBeenCalled();
});

it("captures an error without a digest or render source as empty strings", () => {
  captureRequestError(
    "boom",
    { path: "/api/x", method: "POST", headers: {} },
    {
      routerKind: "App Router",
      routePath: "/api/x",
      routeType: "route",
      revalidateReason: undefined,
    },
  );
  expect(captureServerErrorFn).toHaveBeenCalledWith(
    null,
    "boom",
    expect.objectContaining({ kind: "server.route", digest: "", renderSource: "" }),
  );
});

it.each([
  { dnt: "1" },
  { dnt: ["1"] },
])("captures nothing when the browser asks not to be tracked", (headers) => {
  captureRequestError(
    new Error("x"),
    { path: "/deals/abc", method: "GET", headers },
    renderContext,
  );
  expect(captureServerErrorFn).not.toHaveBeenCalled();
});
