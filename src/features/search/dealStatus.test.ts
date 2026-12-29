import { describe, expect, it } from "vitest";
import { withTestDb } from "@/db/testing";
import { actorOf, addDeal, addNote, run, seedWorld } from "./search.test-helpers";

describe("deal status in search results", () => {
  it("returns each deal's status on a title match", async () => {
    await withTestDb(async (db) => {
      const w = await seedWorld(db);
      const won = await addDeal(db, w, "Twinterm", { status: "won" });
      const open = await addDeal(db, w, "Twinterm", { status: "open" });
      const lost = await addDeal(db, w, "Twinterm", { status: "lost" });
      const r = await run(db, actorOf(w.alice.id), "twinterm");
      expect(Object.fromEntries(r.deals.map((d) => [d.id, d.status]))).toEqual({
        [won]: "won",
        [open]: "open",
        [lost]: "lost",
      });
    });
  });

  it("returns each deal's status on a content match", async () => {
    await withTestDb(async (db) => {
      const w = await seedWorld(db);
      const won = await addDeal(db, w, "Alpha", { status: "won" });
      const open = await addDeal(db, w, "Alpha", { status: "open" });
      await addNote(db, w, "deal", won, "hiddenstatusterm");
      await addNote(db, w, "deal", open, "hiddenstatusterm");
      const r = await run(db, actorOf(w.alice.id), "hiddenstatusterm");
      expect(r.deals.map((d) => d.match?.source)).toEqual(["note", "note"]);
      expect(Object.fromEntries(r.deals.map((d) => [d.id, d.status]))).toEqual({
        [won]: "won",
        [open]: "open",
      });
    });
  });
});
