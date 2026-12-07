import { isNull } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ERROR_IDS } from "@/constants/errorIds";
import { lostReasons } from "@/db/schema";
import { updateSettings } from "@/features/settings/settingsRepo";
import { makeTestDb } from "@/test/db";
import { readLostReasonPolicy, resolveLostReason } from "./lostReasonPolicy";

let h: Awaited<ReturnType<typeof makeTestDb>>;
const sig = () => new AbortController().signal;

beforeAll(async () => {
  h = await makeTestDb();
}, 60_000);

afterAll(async () => {
  await h.close();
});

async function addReason(name: string, order: number): Promise<{ id: string; name: string }> {
  const [row] = await h.db.insert(lostReasons).values({ name, order }).returning();
  if (row === undefined) throw new Error("lost reason insert returned no row");
  return { id: row.id, name: row.name };
}

describe("lost reason policy", () => {
  it("is not required by default and lists active reasons by their order column", async () => {
    const insertedFirst = await addReason("Inserted first, ordered last", 1000);
    const insertedSecond = await addReason("Inserted second, ordered first", -1000);
    const policy = await readLostReasonPolicy(h.db, sig());
    expect(policy.required).toBe(false);
    expect(policy.enabled).toBe(false);
    expect(policy.options[0]).toEqual(insertedSecond);
    expect(policy.options.at(-1)).toEqual(insertedFirst);
  });

  it("resolves to no reason when none is given and the setting is off", async () => {
    const r = await resolveLostReason(h.db, {}, sig());
    expect(r).toEqual({ ok: true, value: null });
  });

  it("rejects a missing reason with E_DEAL_018 listing active names once the setting is on", async () => {
    await updateSettings(h.db, { requireLostReason: true }, sig());
    const policy = await readLostReasonPolicy(h.db, sig());
    expect(policy.required).toBe(true);
    const r = await resolveLostReason(h.db, { lostReasonId: null }, sig());
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.error.id).toBe(ERROR_IDS.DEAL_LOST_REASON_MISSING);
    expect(r.error.id).toBe("E_DEAL_018");
    expect(r.error.message).toContain("Inserted second, ordered first");
  });

  it("resolves an active reason by id", async () => {
    const reason = await addReason("Budget frozen", 5);
    const r = await resolveLostReason(h.db, { lostReasonId: reason.id }, sig());
    expect(r).toEqual({ ok: true, value: reason });
  });

  it("resolves an active reason by exact name", async () => {
    const reason = await addReason("Went silent", 6);
    const r = await resolveLostReason(h.db, { lostReasonName: "Went silent" }, sig());
    expect(r).toEqual({ ok: true, value: reason });
  });

  it("rejects a name that matches no active reason with E_DEAL_005", async () => {
    const r = await resolveLostReason(h.db, { lostReasonName: "went silent" }, sig());
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.error.id).toBe(ERROR_IDS.DEAL_LOST_REASON_INVALID);
    expect(r.error.message).toContain("Went silent");
  });

  it("rejects an id and a name that point at different reasons", async () => {
    const a = await addReason("Reason A", 7);
    await addReason("Reason B", 8);
    const r = await resolveLostReason(
      h.db,
      { lostReasonId: a.id, lostReasonName: "Reason B" },
      sig(),
    );
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.error.id).toBe(ERROR_IDS.DEAL_LOST_REASON_INVALID);
  });

  it("picks the lowest-ordered reason when two active reasons share a name", async () => {
    const later = await addReason("Duplicate name", 50);
    const earlier = await addReason("Duplicate name", 40);
    const r = await resolveLostReason(h.db, { lostReasonName: "Duplicate name" }, sig());
    expect(r).toEqual({ ok: true, value: earlier });
    expect(r.ok && r.value?.id).not.toBe(later.id);
  });

  it("rejects an archived reason id", async () => {
    const reason = await addReason("Archived soon", 9);
    await h.db.update(lostReasons).set({ archivedAt: new Date() });
    const r = await resolveLostReason(h.db, { lostReasonId: reason.id }, sig());
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.error.id).toBe(ERROR_IDS.DEAL_LOST_REASON_INVALID);
  });

  it("does not require a reason when every reason is archived, even with the setting on", async () => {
    const active = await h.db.select().from(lostReasons).where(isNull(lostReasons.archivedAt));
    expect(active).toEqual([]);
    const policy = await readLostReasonPolicy(h.db, sig());
    expect(policy.required).toBe(false);
    expect(policy.enabled).toBe(true);
    const r = await resolveLostReason(h.db, {}, sig());
    expect(r).toEqual({ ok: true, value: null });
  });
});
