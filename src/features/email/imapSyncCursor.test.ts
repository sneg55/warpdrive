import { expect, it } from "vitest";
import { nextSyncCursor } from "./imapSync";

const limit = 50;

it("keeps the last fetched UID when the page has messages", () => {
  expect(
    nextSyncCursor({ afterUid: 10, page: [{ uid: 12 }, { uid: 30 }], uidNext: 100, limit }),
  ).toBe(30);
});

it("advances past an empty UID window instead of wedging the folder", () => {
  expect(nextSyncCursor({ afterUid: 10, page: [], uidNext: 200, limit })).toBe(60);
});

it("advances to the last possible UID when the empty window reaches the end", () => {
  expect(nextSyncCursor({ afterUid: 10, page: [], uidNext: 40, limit })).toBe(39);
});

it("stops once the cursor has reached the highest possible UID", () => {
  expect(nextSyncCursor({ afterUid: 39, page: [], uidNext: 40, limit })).toBeNull();
});
