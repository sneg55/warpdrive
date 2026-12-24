import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import type { LabelColor } from "@/constants/labelColors";
import { withTestDb } from "@/db/testing";
import { seedUser } from "@/db/testing/factories";
import type { AuthUser } from "@/features/permissions/types";
import { resolveMailLabelChips } from "./mailLabelResolve";
import {
  countMailLabelThreads,
  createMailLabel,
  deleteMailLabel,
  findUnknownMailLabelKeys,
  listMailLabels,
  updateMailLabel,
} from "./mailLabelsRepo";
import { setThreadLabel } from "./threadAttributes";

type TestDb = Parameters<Parameters<typeof withTestDb>[0]>[0];
const SIG = (): AbortSignal => AbortSignal.timeout(8000);
const actorOf = (id: string): AuthUser => ({
  id,
  type: "regular",
  isActive: true,
  groupIds: new Set(),
});

async function seedThread(db: TestDb, ownerId: string, address = "o@example.com"): Promise<string> {
  const acct = (
    await db.execute(
      sql`INSERT INTO email_accounts (user_id, email_address) VALUES (${ownerId}, ${address}) RETURNING id`,
    )
  ).rows[0] as { id: string };
  const t = (
    await db.execute(
      sql`INSERT INTO email_threads (provider_thread_id, account_id, subject, last_message_at) VALUES ('t1', ${acct.id}, 'S', now()) RETURNING id`,
    )
  ).rows[0] as { id: string };
  return t.id;
}

describe("mail label catalog (migration 0055)", () => {
  it("seeds the three built-in mail labels with their historic keys + colors", async () => {
    await withTestDb(async (db) => {
      const catalog = await listMailLabels(db, SIG());
      const byKey = new Map(catalog.map((l) => [l.key, l]));
      expect(byKey.get("important")).toMatchObject({ name: "Important", color: "red" });
      expect(byKey.get("to_do")).toMatchObject({ name: "To do", color: "orange" });
      expect(byKey.get("later")).toMatchObject({ name: "Later", color: "blue" });
    });
  });
});

async function newLabel(db: TestDb, name: string, color: LabelColor = "green") {
  const created = await createMailLabel(db, { name, color }, SIG());
  if (!created.ok) throw created.error;
  return created.value;
}

async function threadLabels(db: TestDb, threadId: string): Promise<string[]> {
  const { rows } = await db.execute(sql`SELECT labels FROM email_threads WHERE id=${threadId}`);
  return (rows[0] as { labels: string[] }).labels;
}

describe("createMailLabel", () => {
  it("adds the label after the existing ones", async () => {
    await withTestDb(async (db) => {
      await newLabel(db, "Newsletter");
      const last = (await listMailLabels(db, SIG())).at(-1);
      expect(last).toMatchObject({ name: "Newsletter", color: "green" });
    });
  });

  it("returns the existing label for the same name in another case or spacing", async () => {
    await withTestDb(async (db) => {
      const first = await newLabel(db, "Follow Up", "teal");
      const again = await newLabel(db, "  follow  up ", "red");
      expect(again).toEqual(first);
      const cyrillic = await newLabel(db, "Важно");
      expect((await newLabel(db, "важно")).id).toBe(cyrillic.id);
    });
  });

  it("creates one label when two people add the same name at once", async () => {
    await withTestDb(async (db) => {
      const [a, b] = await Promise.all([newLabel(db, "VIP"), newLabel(db, "vip")]);
      expect(a.id).toBe(b.id);
    });
  });

  it("makes a new label for a name that a renamed label used to have", async () => {
    await withTestDb(async (db) => {
      const urgent = await newLabel(db, "Urgent");
      await updateMailLabel(db, { id: urgent.id, name: "Hot", color: "red" }, SIG());
      const second = await newLabel(db, "Urgent");
      expect(second.name).toBe("Urgent");
      expect(second.key).not.toBe(urgent.key);
    });
  });
});

describe("updateMailLabel", () => {
  it("changes the name and color and keeps the label on its threads", async () => {
    await withTestDb(async (db) => {
      const owner = await seedUser(db, { email: "o@example.com" });
      const threadId = await seedThread(db, owner.id);
      const label = await newLabel(db, "Urgnt");
      await setThreadLabel(
        db,
        { actor: actorOf(owner.id), threadId, key: label.key, applied: true },
        SIG(),
      );

      const updated = await updateMailLabel(
        db,
        { id: label.id, name: " Urgent ", color: "red" },
        SIG(),
      );
      expect(updated.ok && updated.value).toMatchObject({ name: "Urgent", color: "red" });
      const chips = resolveMailLabelChips(
        await listMailLabels(db, SIG()),
        await threadLabels(db, threadId),
      );
      expect(chips.map((c) => c.name)).toEqual(["Urgent"]);
    });
  });

  it("refuses a name another label has, but lets a label change its own case", async () => {
    await withTestDb(async (db) => {
      const label = await newLabel(db, "vip");
      const taken = await updateMailLabel(
        db,
        { id: label.id, name: "IMPORTANT", color: "red" },
        SIG(),
      );
      expect(taken.ok ? null : taken.error.id).toBe("E_GMAIL_034");
      const recased = await updateMailLabel(db, { id: label.id, name: "VIP", color: "red" }, SIG());
      expect(recased.ok && recased.value.name).toBe("VIP");
    });
  });

  it("says so when the label is gone", async () => {
    await withTestDb(async (db) => {
      const r = await updateMailLabel(db, { id: randomUUID(), name: "x", color: "red" }, SIG());
      expect(r.ok ? null : r.error.id).toBe("E_GMAIL_035");
    });
  });
});

describe("deleteMailLabel", () => {
  it("removes the label from every thread, keeps the others in order, and counts them first", async () => {
    await withTestDb(async (db) => {
      const threads: string[] = [];
      for (const email of ["a@example.com", "b@example.com"]) {
        const owner = await seedUser(db, { email });
        threads.push(await seedThread(db, owner.id, email));
      }
      const label = await newLabel(db, "VIP");
      await db.execute(
        sql`UPDATE email_threads SET labels = ARRAY['later', ${label.key.toUpperCase()}, 'important']::text[] WHERE id=${threads[0]}`,
      );
      await db.execute(
        sql`UPDATE email_threads SET labels = ARRAY[${label.key}]::text[] WHERE id=${threads[1]}`,
      );

      expect(await countMailLabelThreads(db, label.id, SIG())).toBe(2);
      const deleted = await deleteMailLabel(db, label.id, SIG());
      expect(deleted.ok).toBe(true);
      expect(await threadLabels(db, threads[0] ?? "")).toEqual(["later", "important"]);
      expect(await threadLabels(db, threads[1] ?? "")).toEqual([]);
      expect((await listMailLabels(db, SIG())).some((l) => l.id === label.id)).toBe(false);
    });
  });

  it("does not bring a deleted label back on old threads when the name is used again", async () => {
    await withTestDb(async (db) => {
      const first = await newLabel(db, "VIP");
      await deleteMailLabel(db, first.id, SIG());
      expect((await newLabel(db, "VIP")).key).not.toBe(first.key);
    });
  });

  it("says so when the label is already gone", async () => {
    await withTestDb(async (db) => {
      const r = await deleteMailLabel(db, randomUUID(), SIG());
      expect(r.ok ? null : r.error.id).toBe("E_GMAIL_035");
    });
  });
});

describe("findUnknownMailLabelKeys", () => {
  it("returns only keys with no catalog row, case-insensitively, and [] for empty input", async () => {
    await withTestDb(async (db) => {
      const vip = await newLabel(db, "VIP");
      const missing = await findUnknownMailLabelKeys(
        db,
        ["IMPORTANT", vip.key.toUpperCase(), "ghost"],
        SIG(),
      );
      expect(missing).toEqual(["ghost"]);
      expect(await findUnknownMailLabelKeys(db, [], SIG())).toEqual([]);
    });
  });
});

describe("no data loss: legacy token labels resolve to catalog entries", () => {
  it("existing important/to_do/later thread labels render as the seeded catalog chips", async () => {
    await withTestDb(async (db) => {
      const owner = await seedUser(db, { email: "o@example.com" });
      const threadId = await seedThread(db, owner.id);
      await db.execute(
        sql`UPDATE email_threads SET labels = ARRAY['important','to_do','later']::text[] WHERE id=${threadId}`,
      );
      const stored = (await db.execute(sql`SELECT labels FROM email_threads WHERE id=${threadId}`))
        .rows[0] as { labels: string[] };
      const catalog = await listMailLabels(db, SIG());
      const chips = resolveMailLabelChips(catalog, stored.labels);
      expect(chips.map((c) => c.name)).toEqual(["Important", "To do", "Later"]);
    });
  });
});
