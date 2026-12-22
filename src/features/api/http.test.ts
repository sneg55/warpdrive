import { describe, expect, test } from "vitest";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import { apiErrorResponse, apiErrorStatus, apiJsonResponse, scopeDenied } from "./http";

describe("API error to status mapping", () => {
  test("the E_API ids map to their statuses", () => {
    expect(apiErrorStatus(ERROR_IDS.API_TOKEN_INVALID)).toBe(401);
    expect(apiErrorStatus(ERROR_IDS.API_TOKEN_REVOKED)).toBe(401);
    expect(apiErrorStatus(ERROR_IDS.API_SCOPE_DENIED)).toBe(403);
    expect(apiErrorStatus(ERROR_IDS.API_MEDIA_TYPE)).toBe(415);
    expect(apiErrorStatus(ERROR_IDS.API_QUERY_INVALID)).toBe(400);
    expect(apiErrorStatus(ERROR_IDS.API_BODY_MALFORMED)).toBe(400);
    expect(apiErrorStatus(ERROR_IDS.API_BODY_NUL_CHARACTER)).toBe(400);
    expect(apiErrorStatus(ERROR_IDS.API_BODY_TOO_LARGE)).toBe(413);
  });

  test("permission denials map to 403 and missing records to 404", () => {
    expect(apiErrorStatus(ERROR_IDS.PERM_DENIED)).toBe(403);
    expect(apiErrorStatus(ERROR_IDS.PERM_SEND_AUTHOR_REQUIRED)).toBe(403);
    expect(apiErrorStatus(ERROR_IDS.CONTACT_NOT_FOUND)).toBe(404);
    expect(apiErrorStatus(ERROR_IDS.LEAD_NOT_FOUND)).toBe(404);
  });

  test("deal and pipeline ids map to their statuses", () => {
    expect(apiErrorStatus(ERROR_IDS.DEAL_NOT_FOUND)).toBe(404);
    expect(apiErrorStatus(ERROR_IDS.PIPELINE_NOT_FOUND)).toBe(404);
    expect(apiErrorStatus(ERROR_IDS.DEAL_STAGE_MISMATCH)).toBe(400);
    expect(apiErrorStatus(ERROR_IDS.DEAL_LOST_REASON_INVALID)).toBe(400);
    expect(apiErrorStatus(ERROR_IDS.DEAL_LOST_REASON_MISSING)).toBe(400);
    expect(apiErrorStatus(ERROR_IDS.DEAL_INPUT_INVALID)).toBe(400);
    expect(apiErrorStatus(ERROR_IDS.DEAL_STATUS_TRANSITION_INVALID)).toBe(409);
  });

  test("note ids map to their statuses", () => {
    expect(apiErrorStatus(ERROR_IDS.NOTE_NOT_FOUND)).toBe(404);
    expect(apiErrorStatus(ERROR_IDS.NOTE_INPUT_INVALID)).toBe(400);
  });

  test("a deal parent answers 404 like the other parent kinds", () => {
    expect(apiErrorStatus(ERROR_IDS.DEAL_NOT_FOUND)).toBe(404);
  });

  test("an invalid contact address maps to 400", () => {
    expect(apiErrorStatus(ERROR_IDS.CONTACT_ADDRESS_INVALID)).toBe(400);
  });

  test("input validation maps to 400 and anything else falls back to 500", () => {
    expect(apiErrorStatus(ERROR_IDS.CONTACT_CREATE_INPUT_INVALID)).toBe(400);
    expect(apiErrorStatus(ERROR_IDS.CF_VALUE_INVALID)).toBe(400);
    expect(apiErrorStatus(ERROR_IDS.CF_INPUT_INVALID)).toBe(400);
    expect(apiErrorStatus(ERROR_IDS.USER_NOT_FOUND)).toBe(404);
    expect(apiErrorStatus(ERROR_IDS.DB_INVARIANT)).toBe(500);
  });

  test("the error body is result shaped JSON", async () => {
    const res = apiErrorResponse(
      new AppError(ERROR_IDS.API_TOKEN_INVALID, "API token is required"),
    );
    expect(res.status).toBe(401);
    expect(res.headers.get("content-type")).toContain("application/json");
    expect(await res.json()).toEqual({
      ok: false,
      error: { id: "E_API_001", message: "API token is required" },
    });
  });

  test("success responses carry their status and body", async () => {
    const res = apiJsonResponse({ id: "x" }, 201);
    expect(res.status).toBe(201);
    expect(res.headers.get("content-type")).toContain("application/json");
    expect(await res.json()).toEqual({ id: "x" });
  });

  test("success and error responses are private and uncacheable", () => {
    expect(apiJsonResponse({ id: "x" }, 200).headers.get("cache-control")).toBe(
      "private, no-store",
    );
    expect(
      apiErrorResponse(
        new AppError(ERROR_IDS.API_TOKEN_INVALID, "API token is required"),
      ).headers.get("cache-control"),
    ).toBe("private, no-store");
  });

  test("the scope gate denies exactly the missing scope", () => {
    expect(scopeDenied(["read", "write"], "write")).toBeNull();
    expect(scopeDenied(["read", "write"], "read")).toBeNull();
    expect(scopeDenied(["read"], "write")?.id).toBe(ERROR_IDS.API_SCOPE_DENIED);
    expect(scopeDenied(["write"], "read")?.id).toBe(ERROR_IDS.API_SCOPE_DENIED);
    expect(scopeDenied([], "read")).not.toBeNull();
  });
});
