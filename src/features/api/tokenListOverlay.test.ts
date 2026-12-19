import { describe, expect, it } from "vitest";
import {
  applyPendingRevocations,
  mergePendingCreates,
  unconfirmedCreates,
} from "./tokenListOverlay";

interface Row {
  id: string;
  name: string;
}

interface RevocableRow extends Row {
  revokedAtIso: string | null;
}

const PENDING_REVOKED_AT = "2026-03-01T00:00:00.000Z";
const SERVER_REVOKED_AT = "2026-02-01T00:00:00.000Z";

describe("mergePendingCreates", () => {
  it("lists pending creates above the server rows", () => {
    const merged = mergePendingCreates([{ id: "a", name: "server" }], [{ id: "b", name: "new" }]);
    expect(merged.map((row) => row.id)).toEqual(["b", "a"]);
  });

  it("drops a pending create once the refreshed server rows contain its id", () => {
    const merged = mergePendingCreates([{ id: "b", name: "server" }], [{ id: "b", name: "new" }]);
    expect(merged).toEqual([{ id: "b", name: "server" }]);
  });

  it("returns the server rows unchanged when nothing is pending", () => {
    const rows: Row[] = [{ id: "a", name: "server" }];
    expect(mergePendingCreates(rows, [])).toEqual(rows);
  });
});

describe("unconfirmedCreates", () => {
  it("keeps only the pending creates the server rows do not list yet", () => {
    const pending = unconfirmedCreates(
      [{ id: "a", name: "server" }],
      [
        { id: "a", name: "confirmed" },
        { id: "b", name: "new" },
      ],
    );
    expect(pending.map((row) => row.id)).toEqual(["b"]);
  });
});

describe("applyPendingRevocations", () => {
  const ROW: RevocableRow = { id: "a", name: "token", revokedAtIso: null };

  it("stamps a pending revocation onto the matching row", () => {
    const [row] = applyPendingRevocations([ROW], new Map([["a", PENDING_REVOKED_AT]]));
    expect(row?.revokedAtIso).toBe(PENDING_REVOKED_AT);
  });

  it("keeps the server revocation time when the server already reports the row revoked", () => {
    const revoked: RevocableRow = { ...ROW, revokedAtIso: SERVER_REVOKED_AT };
    const [row] = applyPendingRevocations([revoked], new Map([["a", PENDING_REVOKED_AT]]));
    expect(row?.revokedAtIso).toBe(SERVER_REVOKED_AT);
  });

  it("leaves rows without a pending revocation as they are", () => {
    const other: RevocableRow = { id: "b", name: "other", revokedAtIso: null };
    const [row] = applyPendingRevocations([other], new Map([["a", PENDING_REVOKED_AT]]));
    expect(row).toBe(other);
  });
});
