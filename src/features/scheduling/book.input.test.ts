import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ERROR_IDS } from "@/constants/errorIds";
import { makeTestDb, type TestDb } from "@/test/db";
import { book } from "./book";
import {
  bookingRequest,
  fakeDeps,
  rowsOfHost,
  seedHost,
  seedLink,
} from "./bookingFixtures.test-helpers";
import { signal, typeId } from "./linkFixtures.test-helpers";

let h: TestDb;
let meeting: string;

beforeAll(async () => {
  h = await makeTestDb();
  meeting = await typeId(h.db);
}, 60_000);
afterAll(async () => {
  await h.close();
});

const size = (value: string) => ({ fieldId: "size", value });

describe("book refuses bad input", () => {
  it.each([
    ["a repeated field id", { answers: [size("1"), size("2")] }],
    ["a long answer", { answers: [size("a".repeat(501))] }],
    ["a null byte in an answer", { answers: [size("a\u0000b")] }],
    ["a blank name", { name: "  " }],
    ["a long name", { name: "a".repeat(101) }],
    ["a line break in the name", { name: "Jane\nDoe" }],
    ["a link in the name", { name: "Jane HTTPS://evil.example" }],
    ["a www address in the name", { name: "Jane WWW.evil.example" }],
    ["a bad email", { email: "jane" }],
    ["a long email", { email: `${"a".repeat(243)}@example.com` }],
    ["an unknown zone", { timeZone: "Mars/Olympus" }],
    ["a key that is not a UUID", { idempotencyKey: "1" }],
    ["a start that is not an instant", { start: "2030-01-08 10:00" }],
    ["a start before 2000", { start: "1999-12-31T23:30:00.000Z" }],
    ["a start after 2100", { start: "2101-01-01T00:00:00.000Z" }],
    ["a start at the end of time", { start: "9999-12-31T23:59:59.999Z" }],
    ["half a surrogate pair in an answer", { answers: [size("a\ud800")] }],
    ["half a surrogate pair in the name", { name: "Jane\udc00" }],
    ["half a surrogate pair in the email", { email: "a\ud800@example.com" }],
    ["half a surrogate pair in the zone", { timeZone: "UTC\ud800" }],
  ])("such as %s", async (_name, patch) => {
    const host = await seedHost(h.db);
    const { token } = await seedLink(h.db, {
      ownerId: host.id,
      activityTypeId: meeting,
      inviteeFields: [{ id: "size", label: "Size", required: true }],
    });
    const request = bookingRequest({ answers: [size("10")], ...patch });

    const r = await book(h.db, fakeDeps().deps, token, request, signal);

    expect(r).toMatchObject({ ok: false, error: { id: ERROR_IDS.SCHED_INPUT_INVALID } });
    expect(await rowsOfHost(h.db, host.id)).toEqual({ activities: 0, bookings: 0 });
  });

  it.each([
    ["a question added as required", { answers: [] }],
    ["a question made required", { answers: [size("  ")] }],
    ["a question removed", { answers: [size("1"), { fieldId: "nope", value: "1" }] }],
  ])("says the questions changed after %s", async (_name, patch) => {
    const host = await seedHost(h.db);
    const { token } = await seedLink(h.db, {
      ownerId: host.id,
      activityTypeId: meeting,
      inviteeFields: [{ id: "size", label: "Size", required: true }],
    });

    const r = await book(h.db, fakeDeps().deps, token, bookingRequest(patch), signal);

    expect(r).toMatchObject({ ok: false, error: { id: ERROR_IDS.SCHED_QUESTIONS_CHANGED } });
    expect(await rowsOfHost(h.db, host.id)).toEqual({ activities: 0, bookings: 0 });
  });

  it.each([
    "2000-01-01T00:00:00.000Z",
    "2100-12-31T23:30:00.000Z",
  ])("reads a start of %s, which no link offers", async (start) => {
    const host = await seedHost(h.db);
    const { token } = await seedLink(h.db, { ownerId: host.id, activityTypeId: meeting });

    const r = await book(h.db, fakeDeps().deps, token, bookingRequest({ start }), signal);

    expect(r).toMatchObject({ ok: false, error: { id: ERROR_IDS.SCHED_SLOT_TAKEN } });
  });

  it("takes a whole surrogate pair", async () => {
    const host = await seedHost(h.db);
    const { token } = await seedLink(h.db, {
      ownerId: host.id,
      activityTypeId: meeting,
      inviteeFields: [{ id: "size", label: "Size", required: true }],
    });
    const request = bookingRequest({ name: "Jane \u{1F642}", answers: [size("\u{1F642}")] });

    const r = await book(h.db, fakeDeps().deps, token, request, signal);

    expect(r).toMatchObject({
      ok: true,
      value: { booking: { inviteeName: "Jane \u{1F642}", answers: [{ value: "\u{1F642}" }] } },
    });
  });
});
