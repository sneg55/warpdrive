import { afterEach, expect, it, vi } from "vitest";

const captureMock = vi.hoisted(() => vi.fn());
vi.mock("./capture", () => ({ capture: captureMock, currentRoute: () => "/pipeline/1" }));

import { ERROR_IDS } from "@/constants/errorIds";
import { withActionTelemetry } from "./resultSeam";

afterEach(() => vi.clearAllMocks());

it("emits app_action_failed and still calls the original reporter", () => {
  const original = vi.fn();
  const wrapped = withActionTelemetry(original, "deal");
  wrapped(ERROR_IDS.PERM_DENIED);
  expect(captureMock).toHaveBeenCalledWith("app_action_failed", {
    errorId: ERROR_IDS.PERM_DENIED,
    surface: "deal",
    route: "/pipeline/1",
  });
  expect(original).toHaveBeenCalledWith(ERROR_IDS.PERM_DENIED);
});

it("uses empty errorId when none given", () => {
  const wrapped = withActionTelemetry(vi.fn(), "app");
  wrapped(undefined);
  expect(captureMock).toHaveBeenCalledWith(
    "app_action_failed",
    expect.objectContaining({ errorId: "" }),
  );
});

it("records the missing flag and passes the whole error on", () => {
  const original = vi.fn();
  const error = {
    id: ERROR_IDS.PERM_DENIED,
    denial: { kind: "flag" as const, flag: "deal.edit_any" as const },
  };
  withActionTelemetry(original, "deal")(error);
  expect(captureMock).toHaveBeenCalledWith("app_action_failed", {
    errorId: ERROR_IDS.PERM_DENIED,
    surface: "deal",
    route: "/pipeline/1",
    denialFlag: "deal.edit_any",
  });
  expect(original).toHaveBeenCalledWith(error);
});

it("records the denial reason", () => {
  withActionTelemetry(
    vi.fn(),
    "app",
  )({
    id: ERROR_IDS.PERM_DENIED,
    denial: { kind: "reason", reason: "mailbox_access" },
  });
  expect(captureMock).toHaveBeenCalledWith(
    "app_action_failed",
    expect.objectContaining({ denialReason: "mailbox_access" }),
  );
});
