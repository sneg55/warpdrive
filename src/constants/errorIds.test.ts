import { describe, expect, test } from "vitest";
import { extensionErrorDetails } from "@/extensions/shared/errorDetails";
import { extensionErrorIds } from "@/extensions/shared/errorIds";
import { AppError, ERROR_IDS, type ErrorId, isErrorId, RETIRED_ERROR_IDS } from "./errorIds";

const CORE_IDS = Object.entries(ERROR_IDS)
  .filter(([key]) => !(key in extensionErrorIds))
  .map(([, id]) => id);

describe("error IDs", () => {
  test("every core id matches E_<DOMAIN>_<NNN> with a known domain", () => {
    const domains = [
      "AUTH",
      "OAUTH",
      "GMAIL",
      "SYNC",
      "FILE",
      "JOBS",
      "PERM",
      "DEAL",
      "LEAD",
      "PIPELINE",
      "STAGE",
      "GOAL",
      "CONTACT",
      "DB",
      "WS",
      "CF",
      "NOTE",
      "COMMENT",
      "IMPORT",
      "ACTIVITY",
      "USER",
      "NOTIF",
      "SEARCH",
      "STATS",
      "LABEL",
      "LOSTREASON",
      "ENRICH",
      "UI",
      "INTERCOM",
      "BREVO",
      "X",
      "AINBOX",
      "EMAIL",
      "IMAP",
      "API",
      "SCHED",
      "SETUP",
    ];
    for (const id of CORE_IDS) {
      const m = /^E_([A-Z]+)_(\d{3})$/.exec(id);
      expect(m, `bad id: ${id}`).not.toBeNull();
      expect(domains).toContain(m![1]);
    }
  });

  test("every extension id uses the reserved prefix, takes no core name and is described", () => {
    expect(ERROR_IDS).toMatchObject(extensionErrorIds);
    const ids = Object.values<string>(extensionErrorIds);
    for (const id of ids) expect(id).toMatch(/^E_EXT_(?:[A-Z]+_)?\d{3}$/);
    expect(Object.keys(extensionErrorDetails).sort()).toEqual(ids.sort());
  });

  test("ids are unique", () => {
    const values = Object.values(ERROR_IDS);
    expect(new Set(values).size).toBe(values.length);
  });

  test("retired ids stay registered, searchable and explained so they are never reused", () => {
    expect(RETIRED_ERROR_IDS.get(ERROR_IDS.DEAL_LOST_REASON_REQUIRED)).toMatch(/lost reason/i);
    expect(RETIRED_ERROR_IDS.get(ERROR_IDS.STATS_NO_PIPELINE)).toMatch(/all pipelines/i);
    expect(RETIRED_ERROR_IDS.get(ERROR_IDS.ACTIVITY_FORBIDDEN)).toMatch(/E_PERM_001/);
    const live = new Set<string>(Object.values(ERROR_IDS));
    for (const [id, reason] of RETIRED_ERROR_IDS) {
      expect(live.has(id)).toBe(true);
      expect(reason.length).toBeGreaterThan(0);
    }
  });

  test("AppError carries id and context", () => {
    const e = new AppError(ERROR_IDS.PERM_DENIED, "nope", { userId: "u1" });
    expect(e.id).toBe("E_PERM_001");
    expect(e.context).toEqual({ userId: "u1" });
    expect(e.name).toBe("AppError");
    const id: ErrorId = e.id;
    expect(id).toBeTypeOf("string");
  });

  test("the Intercom integration has its own ids", () => {
    expect(ERROR_IDS.INTERCOM_HTTP_FAILED).toBe("E_INTERCOM_001");
    expect(ERROR_IDS.INTERCOM_RATE_LIMITED).toBe("E_INTERCOM_002");
    expect(ERROR_IDS.INTERCOM_NETWORK_FAILED).toBe("E_INTERCOM_003");
    expect(ERROR_IDS.INTERCOM_PARSE_FAILED).toBe("E_INTERCOM_004");
    expect(ERROR_IDS.INTERCOM_NOT_FOUND).toBe("E_INTERCOM_005");
    expect(ERROR_IDS.INTERCOM_CONVERSATION_DENIED).toBe("E_INTERCOM_006");
  });

  test("the Brevo integration has its own ids", () => {
    expect(ERROR_IDS.BREVO_HTTP_FAILED).toBe("E_BREVO_001");
    expect(ERROR_IDS.BREVO_RATE_LIMITED).toBe("E_BREVO_002");
    expect(ERROR_IDS.BREVO_NETWORK_FAILED).toBe("E_BREVO_003");
    expect(ERROR_IDS.BREVO_PARSE_FAILED).toBe("E_BREVO_004");
    expect(ERROR_IDS.BREVO_UNAUTHORIZED).toBe("E_BREVO_005");
  });

  test("isErrorId accepts only registered ids, so text read from a DB row or a thrown message is checked before use", () => {
    expect(isErrorId(ERROR_IDS.GMAIL_GRANT_REVOKED)).toBe(true);
    expect(isErrorId("E_IMPORT_UPLOAD")).toBe(false);
    expect(isErrorId("")).toBe(false);
    expect(isErrorId("Network request failed")).toBe(false);
    expect(isErrorId(null)).toBe(false);
    expect(isErrorId(undefined)).toBe(false);
  });

  test("errors that carry no registered id, a busy lead conversion, and a refused import upload have their own ids", () => {
    expect(ERROR_IDS.UI_ERROR_UNIDENTIFIED).toBe("E_UI_004");
    expect(ERROR_IDS.LEAD_CONVERT_IN_PROGRESS).toBe("E_LEAD_009");
    expect(ERROR_IDS.IMPORT_UPLOAD_FAILED).toBe("E_IMPORT_012");
  });

  test("the HTTP API has its own ids", () => {
    expect(ERROR_IDS.API_TOKEN_INVALID).toBe("E_API_001");
    expect(ERROR_IDS.API_TOKEN_REVOKED).toBe("E_API_002");
    expect(ERROR_IDS.API_SCOPE_DENIED).toBe("E_API_003");
    expect(ERROR_IDS.API_MEDIA_TYPE).toBe("E_API_004");
    expect(ERROR_IDS.API_QUERY_INVALID).toBe("E_API_005");
    expect(ERROR_IDS.API_BODY_MALFORMED).toBe("E_API_006");
    expect(ERROR_IDS.API_TOKEN_TARGET_UNAVAILABLE).toBe("E_API_009");
  });

  test("the meeting scheduler has its own ids", () => {
    expect(ERROR_IDS.SCHED_INPUT_INVALID).toBe("E_SCHED_001");
    expect(ERROR_IDS.SCHED_LINK_NOT_FOUND).toBe("E_SCHED_002");
    expect(ERROR_IDS.SCHED_UNAVAILABLE).toBe("E_SCHED_003");
    expect(ERROR_IDS.SCHED_SLOT_TAKEN).toBe("E_SCHED_004");
    expect(ERROR_IDS.SCHED_LINK_CLOSED).toBe("E_SCHED_005");
    expect(ERROR_IDS.SCHED_TOO_MANY_BOOKINGS).toBe("E_SCHED_006");
    expect(ERROR_IDS.SCHED_BOOKING_NOT_FOUND).toBe("E_SCHED_007");
    expect(ERROR_IDS.SCHED_BOOKING_CANCELLED).toBe("E_SCHED_008");
    expect(ERROR_IDS.SCHED_BOOKING_STARTED).toBe("E_SCHED_009");
    expect(ERROR_IDS.SCHED_CALENDAR_NOT_CONNECTED).toBe("E_SCHED_010");
    expect(ERROR_IDS.SCHED_CALENDAR_DENIED).toBe("E_SCHED_011");
    expect(ERROR_IDS.SCHED_CALENDAR_API_DISABLED).toBe("E_SCHED_012");
    expect(ERROR_IDS.SCHED_CALENDAR_UNAVAILABLE).toBe("E_SCHED_013");
    expect(ERROR_IDS.SCHED_EVENT_EXISTS).toBe("E_SCHED_014");
    expect(ERROR_IDS.SCHED_EVENT_GONE).toBe("E_SCHED_015");
    expect(ERROR_IDS.SCHED_MEET_REFUSED).toBe("E_SCHED_016");
    expect(ERROR_IDS.SCHED_GMAIL_SCOPES_MISSING).toBe("E_SCHED_017");
    expect(ERROR_IDS.SCHED_RATE_LIMITED).toBe("E_SCHED_018");
    expect(ERROR_IDS.ACTIVITY_BOOKED_NEEDS_TIME).toBe("E_ACTIVITY_008");
  });
});
