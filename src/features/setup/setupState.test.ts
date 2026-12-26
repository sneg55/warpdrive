import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import type { ImportStatus } from "@/constants/importStatus";
import { importRows, settings, users } from "@/db/schema";
import { withTestDb } from "@/db/testing";
import { seedUser } from "@/db/testing/factories";
import { upsertUserOnLogin } from "@/features/auth/bootstrap";
import { commitBatch } from "@/features/import/batch";
import {
  adminActorFor,
  personRow,
  seedBatchWithRows,
} from "@/features/import/pipedriveImport.testHelpers";
import { undoBatch } from "@/features/import/undoJob";
import type { ImportTarget } from "@/features/import/wizardState";
import {
  actorOf,
  addBatch,
  PIPEDRIVE_TARGETS,
  type SetupTestDb,
  signal,
} from "./setup.testHelpers";
import { loadSetup, openSetupFor } from "./setupState";
import { hideSetup, markSetupStep } from "./setupWrites";

const YESTERDAY = new Date("2026-12-25T10:00:00Z");

async function fileOf(db: SetupTestDb, target: ImportTarget) {
  const { files } = await loadSetup(db, signal);
  return files.find((f) => f.target === target)?.status;
}

async function dataStep(db: SetupTestDb) {
  return (await loadSetup(db, signal)).steps.data;
}

describe("a new workspace", () => {
  it("opens setup for its first admin with nothing done, and for nobody else", async () => {
    await withTestDb(async (db) => {
      const identity = {
        email: "admin@example.com",
        sub: "first",
        name: "Ada",
        preferredUsername: null,
        avatarUrl: null,
      };
      const login = await upsertUserOnLogin(db, { provider: "google", identity }, signal);
      if (!login.ok) throw new Error(login.error);
      expect(login.value.isAdmin).toBe(true);
      const id = login.value.userId;

      expect(await openSetupFor(db, actorOf(id, "admin"), signal)).toEqual({
        steps: { currency: "open", stages: "open", team: "open", data: "open" },
        files: [
          { target: "organization", status: "missing" },
          { target: "person", status: "missing" },
          { target: "lead", status: "missing" },
          { target: "deal", status: "missing" },
          { target: "activity", status: "missing" },
          { target: "note", status: "missing" },
        ],
        hasTeammates: false,
        done: 0,
        finished: false,
        hidden: false,
      });
      const manager = actorOf(id, "regular", new Set(["permissions.manage", "data.import"]));
      expect(await openSetupFor(db, manager, signal)).toBeNull();
      expect(await openSetupFor(db, null, signal)).toBeNull();
    });
  });
});

describe("team step", () => {
  it.each([
    ["an active colleague", { isActive: true, invitedAt: null }, "automatic"],
    ["an invited colleague", { isActive: true, invitedAt: YESTERDAY }, "automatic"],
    ["a deactivated colleague", { isActive: false, invitedAt: null }, "open"],
  ] as const)("with %s", async (_name, colleague, expected) => {
    await withTestDb(async (db) => {
      await seedUser(db, { isAdmin: true });
      await seedUser(db, colleague);
      const state = await loadSetup(db, signal);
      expect(state.steps.team).toBe(expected);
      expect(state.hasTeammates).toBe(expected === "automatic");
    });
  });

  it("keeps the owner warning when the step is only marked by hand", async () => {
    await withTestDb(async (db) => {
      await seedUser(db, { isAdmin: true });
      await markSetupStep(db, "team", true, signal);
      expect(await loadSetup(db, signal)).toMatchObject({
        steps: { team: "marked" },
        hasTeammates: false,
      });
    });
  });
});

describe("Pipedrive files", () => {
  it.each<[string, { status: ImportStatus; undoneAt?: Date }[], string]>([
    ["one completed batch", [{ status: "completed" }], "imported"],
    ["only partial batches", [{ status: "partial" }, { status: "partial" }], "partial"],
    [
      "a completed and a partial batch",
      [{ status: "partial" }, { status: "completed" }],
      "imported",
    ],
    ["a completed batch that was undone", [{ status: "undone", undoneAt: YESTERDAY }], "missing"],
    [
      "an undone batch that was imported again",
      [{ status: "undone", undoneAt: YESTERDAY }, { status: "completed" }],
      "imported",
    ],
    [
      "an undone batch followed by a partial one",
      [{ status: "undone", undoneAt: YESTERDAY }, { status: "partial" }],
      "partial",
    ],
    ["a batch being undone", [{ status: "undoing" }], "missing"],
    [
      "a completed batch with an undo date",
      [{ status: "completed", undoneAt: YESTERDAY }],
      "missing",
    ],
    [
      "batches that never landed",
      [{ status: "failed" }, { status: "importing" }, { status: "ready" }],
      "missing",
    ],
  ])("%s", async (_name, batches, expected) => {
    await withTestDb(async (db) => {
      const admin = await seedUser(db, { isAdmin: true });
      for (const batch of batches) {
        await addBatch(db, admin.id, { source: "pipedrive", target: "person", ...batch });
      }
      expect(await fileOf(db, "person")).toBe(expected);
      expect(await fileOf(db, "organization")).toBe("missing");
    });
  });

  it("follows a real import that fails in part, is run again and is then undone", async () => {
    await withTestDb(async (db) => {
      const admin = await seedUser(db, { isAdmin: true });
      const actor = adminActorFor(admin.id);
      const people = {
        source: "pipedrive" as const,
        target: "person" as const,
        rows: [personRow("1", "Ann"), personRow("2", "Ben")],
      };
      const first = await seedBatchWithRows(db, admin.id, people);
      await db
        .update(importRows)
        .set({ status: "invalid" })
        .where(eq(importRows.id, first.rowIds[1] ?? ""));
      await commitBatch(db, actor, first.batchId, signal);
      expect(await fileOf(db, "person")).toBe("partial");

      const second = await seedBatchWithRows(db, admin.id, people);
      await commitBatch(db, actor, second.batchId, signal);
      expect(await fileOf(db, "person")).toBe("imported");

      await undoBatch(db, actor, second.batchId, signal);
      expect(await fileOf(db, "person")).toBe("partial");
      await undoBatch(db, actor, first.batchId, signal);
      expect(await fileOf(db, "person")).toBe("missing");
    });
  });
});

describe("data step", () => {
  it("ticks when all six files are in, whoever imported them, and not before", async () => {
    await withTestDb(async (db) => {
      const admin = await seedUser(db, { isAdmin: true });
      const colleague = await seedUser(db);
      const [last, ...others] = [...PIPEDRIVE_TARGETS].reverse();
      for (const [i, target] of others.entries()) {
        const by = i % 2 === 0 ? admin.id : colleague.id;
        await addBatch(db, by, { source: "pipedrive", target, status: "completed" });
      }
      const target = last ?? "note";
      await addBatch(db, admin.id, { source: "pipedrive", target, status: "partial" });
      expect(await dataStep(db)).toBe("open");
      await addBatch(db, admin.id, { source: "pipedrive", target, status: "completed" });
      expect(await dataStep(db)).toBe("automatic");
    });
  });

  it.each<ImportTarget>([
    "organization",
    "person",
    "deal",
    "lead",
    "activity",
  ])("ticks after one completed CSV import of type %s", async (target) => {
    await withTestDb(async (db) => {
      const admin = await seedUser(db, { isAdmin: true });
      await addBatch(db, admin.id, { source: "csv", target, status: "completed" });
      expect(await dataStep(db)).toBe("automatic");
      expect(await fileOf(db, target)).toBe("missing");
    });
  });

  it("stays open after a CSV import that landed in part or was undone", async () => {
    await withTestDb(async (db) => {
      const admin = await seedUser(db, { isAdmin: true });
      await addBatch(db, admin.id, { source: "csv", target: "person", status: "partial" });
      await addBatch(db, admin.id, {
        source: "csv",
        target: "person",
        status: "undone",
        undoneAt: YESTERDAY,
      });
      expect(await dataStep(db)).toBe("open");
    });
  });
});

describe("finishing", () => {
  it("needs the currency and the stages marked by hand, however much else is done", async () => {
    await withTestDb(async (db) => {
      const admin = await seedUser(db, { isAdmin: true });
      await seedUser(db);
      await addBatch(db, admin.id, { source: "csv", target: "person", status: "completed" });
      expect(await loadSetup(db, signal)).toMatchObject({
        steps: { currency: "open", stages: "open", team: "automatic", data: "automatic" },
        done: 2,
        finished: false,
      });
    });
  });

  it("is recorded once an admin's page sees all four steps done, and an undone import does not reopen it", async () => {
    await withTestDb(async (db) => {
      const user = await seedUser(db, { isAdmin: true });
      const admin = actorOf(user.id, "admin");
      const colleague = await seedUser(db);
      for (const step of ["currency", "stages"] as const) {
        await markSetupStep(db, step, true, signal);
      }
      const { batchId } = await seedBatchWithRows(db, user.id, {
        source: "csv",
        target: "person",
        rows: [personRow("1", "Ann")],
      });
      expect(await openSetupFor(db, admin, signal)).toMatchObject({ done: 3 });

      await commitBatch(db, adminActorFor(user.id), batchId, signal);
      expect(await openSetupFor(db, admin, signal)).toBeNull();
      const [finished] = await db.select().from(settings);
      expect(finished?.setupFinishedAt).toBeInstanceOf(Date);

      await undoBatch(db, adminActorFor(user.id), batchId, signal);
      await db.update(users).set({ isActive: false }).where(eq(users.id, colleague.id));
      expect(await openSetupFor(db, admin, signal)).toBeNull();
      expect(await loadSetup(db, signal)).toMatchObject({
        steps: { team: "open", data: "open" },
        finished: true,
      });
      const [later] = await db.select().from(settings);
      expect(later?.setupFinishedAt).toEqual(finished?.setupFinishedAt);
    });
  });

  it("is not needed for Hide, which closes setup for every admin but keeps the state readable", async () => {
    await withTestDb(async (db) => {
      const first = await seedUser(db, { isAdmin: true });
      const second = await seedUser(db, { isAdmin: true });
      await hideSetup(db, signal);
      expect(await openSetupFor(db, actorOf(first.id, "admin"), signal)).toBeNull();
      expect(await openSetupFor(db, actorOf(second.id, "admin"), signal)).toBeNull();
      expect(await loadSetup(db, signal)).toMatchObject({ hidden: true, finished: false, done: 1 });
    });
  });
});
