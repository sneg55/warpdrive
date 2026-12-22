import { eq, sql } from "drizzle-orm";
import { describe, expect, test } from "vitest";
import { deals, leads, mentions, notes, notifications, organizations, persons } from "@/db/schema";
import { withTestDb } from "@/db/testing";
import { seedPipelineWithStages, seedUser } from "@/db/testing/factories";
import { makeTestDb } from "@/test/db";
import { getNote, getNotes, postNotes, putNote } from "./notesApi";
import { createApiToken } from "./tokensRepo";

const SIG = (): AbortSignal => AbortSignal.timeout(10_000);

const UUID_A = "b15f0e64-8d1c-4f3a-9e2b-6a7c5d4e3f21";
const UUID_B = "0c9a1e64-8d1c-4f3a-9e2b-6a7c5d4e3f22";

interface ApiErrorBody {
  ok: boolean;
  error: { id: string; message: string };
}

async function errorBody(res: Response): Promise<ApiErrorBody> {
  return (await res.json()) as ApiErrorBody;
}

interface RequestOptions {
  token?: string;
  method?: string;
  body?: string;
  contentType?: string | null;
  url?: string;
}

function noteRequest(opts: RequestOptions): Request {
  const headers = new Headers();
  if (opts.contentType !== null)
    headers.set("content-type", opts.contentType ?? "application/json");
  if (opts.token !== undefined) headers.set("x-api-token", opts.token);
  return new Request(opts.url ?? "http://localhost/api/v1/notes", {
    method: opts.method ?? "POST",
    headers,
    body: opts.body,
  });
}

interface SeededToken {
  userId: string;
  token: string;
}

async function seedToken(
  db: Parameters<Parameters<typeof withTestDb>[0]>[0],
  scopes?: string[],
): Promise<SeededToken> {
  const user = await seedUser(db);
  const created = await createApiToken(
    db,
    { userId: user.id, name: "Notes", scopes, createdBy: user.id },
    SIG(),
  );
  if (!created.ok) throw new Error("token creation failed");
  return { userId: user.id, token: created.value.token };
}

async function seedParent(
  db: Parameters<Parameters<typeof withTestDb>[0]>[0],
  kind: "person" | "organization" | "lead" | "deal",
  ownerId: string,
  visibilityLevel: "all" | "owner",
): Promise<string> {
  if (kind === "person") {
    const [row] = await db
      .insert(persons)
      .values({ name: "Jane Doe", ownerId, visibilityLevel })
      .returning();
    if (row === undefined) throw new Error("seedPerson failed");
    return row.id;
  }
  if (kind === "organization") {
    const [row] = await db
      .insert(organizations)
      .values({ name: "Acme", ownerId, visibilityLevel })
      .returning();
    if (row === undefined) throw new Error("seedOrg failed");
    return row.id;
  }
  if (kind === "lead") {
    const [row] = await db
      .insert(leads)
      .values({ title: "Inbound", ownerId, visibilityLevel })
      .returning();
    if (row === undefined) throw new Error("seedLead failed");
    return row.id;
  }
  const pipe = await seedPipelineWithStages(db, ["Open"]);
  const stage = pipe.stages[0];
  if (stage === undefined) throw new Error("seedDeal failed");
  const [row] = await db
    .insert(deals)
    .values({
      title: "Deal",
      pipelineId: pipe.pipeline.id,
      stageId: stage.id,
      ownerId,
      visibilityLevel,
    })
    .returning();
  if (row === undefined) throw new Error("seedDeal failed");
  return row.id;
}

const PARENT_FIELDS = {
  person: "personId",
  deal: "dealId",
  organization: "orgId",
  lead: "leadId",
} as const;

async function countNotes(db: Parameters<Parameters<typeof withTestDb>[0]>[0]): Promise<number> {
  const counted = await db.execute(sql`select count(*)::int as n from notes`);
  return (counted.rows[0] as { n: number } | undefined)?.n ?? -1;
}

describe("notes API authentication and scopes", () => {
  test("without a token every route answers 401 E_API_001", async () => {
    await withTestDb(async (db) => {
      const post = await postNotes(
        db,
        noteRequest({ body: JSON.stringify({ personId: UUID_A, body: "x" }) }),
        SIG(),
      );
      expect(post.status).toBe(401);
      expect((await errorBody(post)).error.id).toBe("E_API_001");

      const get = await getNotes(
        db,
        noteRequest({ method: "GET", url: `http://localhost/api/v1/notes?personId=${UUID_A}` }),
        SIG(),
      );
      expect(get.status).toBe(401);

      const getOne = await getNote(db, noteRequest({ method: "GET" }), SIG(), UUID_A);
      expect(getOne.status).toBe(401);

      const put = await putNote(db, noteRequest({ method: "PUT", body: "{}" }), SIG(), UUID_A);
      expect(put.status).toBe(401);
    });
  });

  test("a read-only token cannot write and a write-only token cannot read", async () => {
    await withTestDb(async (db) => {
      const reader = await seedToken(db, ["read"]);
      const post = await postNotes(
        db,
        noteRequest({ token: reader.token, body: JSON.stringify({ personId: UUID_A, body: "x" }) }),
        SIG(),
      );
      expect(post.status).toBe(403);
      expect((await errorBody(post)).error.id).toBe("E_API_003");

      const writer = await seedToken(db, ["write"]);
      const get = await getNotes(
        db,
        noteRequest({
          token: writer.token,
          method: "GET",
          url: `http://localhost/api/v1/notes?personId=${UUID_A}`,
        }),
        SIG(),
      );
      expect(get.status).toBe(403);
      expect((await errorBody(get)).error.id).toBe("E_API_003");
    });
  });

  test("note responses carry Cache-Control private, no-store", async () => {
    const h = await makeTestDb();
    try {
      const t = await seedToken(h.db);
      const personId = await seedParent(h.db, "person", t.userId, "all");

      const created = await postNotes(
        h.db,
        noteRequest({ token: t.token, body: JSON.stringify({ personId, body: "cc" }) }),
        SIG(),
      );
      expect(created.headers.get("cache-control")).toBe("private, no-store");

      const listed = await getNotes(
        h.db,
        noteRequest({
          token: t.token,
          method: "GET",
          url: `http://localhost/api/v1/notes?personId=${personId}`,
        }),
        SIG(),
      );
      expect(listed.headers.get("cache-control")).toBe("private, no-store");

      const denied = await getNotes(
        h.db,
        noteRequest({ method: "GET", url: "http://localhost/api/v1/notes" }),
        SIG(),
      );
      expect(denied.headers.get("cache-control")).toBe("private, no-store");
    } finally {
      await h.close();
    }
  });
});

describe("POST /api/v1/notes", () => {
  test("creates a note with each parent kind and returns the record", async () => {
    await withTestDb(async (db) => {
      const t = await seedToken(db);
      for (const kind of ["person", "organization", "deal", "lead"] as const) {
        const parentId = await seedParent(db, kind, t.userId, "all");
        const res = await postNotes(
          db,
          noteRequest({
            token: t.token,
            body: JSON.stringify({ [PARENT_FIELDS[kind]]: parentId, body: "hello", pinned: true }),
          }),
          SIG(),
        );
        expect(res.status).toBe(201);
        const record = (await res.json()) as Record<string, unknown>;
        expect(record.id).toBeTruthy();
        expect(record.entityType).toBe(kind);
        expect(record.entityId).toBe(parentId);
        expect(record.body).toBe("hello");
        expect(record.pinned).toBe(true);
        expect(record.authorId).toBe(t.userId);
        expect(typeof record.createdAt).toBe("string");
        expect(typeof record.updatedAt).toBe("string");
      }
    });
  });

  test("pinned defaults to false", async () => {
    await withTestDb(async (db) => {
      const t = await seedToken(db);
      const personId = await seedParent(db, "person", t.userId, "all");
      const res = await postNotes(
        db,
        noteRequest({ token: t.token, body: JSON.stringify({ personId, body: "x" }) }),
        SIG(),
      );
      expect(res.status).toBe(201);
      expect(((await res.json()) as Record<string, unknown>).pinned).toBe(false);
    });
  });

  test("an invisible parent answers the visibility error and writes nothing", async () => {
    await withTestDb(async (db) => {
      const t = await seedToken(db);
      const other = await seedToken(db);
      const hiddenDeal = await seedParent(db, "deal", other.userId, "owner");
      const hiddenPerson = await seedParent(db, "person", other.userId, "owner");

      const dealRes = await postNotes(
        db,
        noteRequest({ token: t.token, body: JSON.stringify({ dealId: hiddenDeal, body: "x" }) }),
        SIG(),
      );
      expect(dealRes.status).toBe(404);
      expect((await errorBody(dealRes)).error.id).toBe("E_DEAL_001");

      const personRes = await postNotes(
        db,
        noteRequest({
          token: t.token,
          body: JSON.stringify({ personId: hiddenPerson, body: "x" }),
        }),
        SIG(),
      );
      expect(personRes.status).toBe(404);
      expect((await errorBody(personRes)).error.id).toBe("E_CONTACT_001");

      expect(await countNotes(db)).toBe(0);
    });
  });

  test("input problems answer 400 E_NOTE_002", async () => {
    await withTestDb(async (db) => {
      const t = await seedToken(db);
      const personId = await seedParent(db, "person", t.userId, "all");
      const cases = [
        { body: JSON.stringify({ body: "no parent" }) },
        { body: JSON.stringify({ personId, dealId: UUID_A, body: "two parents" }) },
        { body: JSON.stringify({ personId, body: "" }) },
        { body: JSON.stringify({ personId, body: "a".repeat(50_001) }) },
        { body: JSON.stringify({ personId, body: "x", userId: "extra" }) },
        { body: "not json" },
      ];
      for (const c of cases) {
        const res = await postNotes(db, noteRequest({ token: t.token, body: c.body }), SIG());
        expect(res.status).toBe(400);
        const body = await errorBody(res);
        expect(["E_NOTE_002", "E_API_006"]).toContain(body.error.id);
      }
      expect(await countNotes(db)).toBe(0);
    });
  });

  test("a non-json content type answers 415 E_API_004", async () => {
    await withTestDb(async (db) => {
      const t = await seedToken(db);
      const res = await postNotes(
        db,
        noteRequest({ token: t.token, body: "x", contentType: "text/plain" }),
        SIG(),
      );
      expect(res.status).toBe(415);
      expect((await errorBody(res)).error.id).toBe("E_API_004");
    });
  });
});

describe("GET /api/v1/notes", () => {
  test("lists pinned first, then newest first, excluding deleted notes", async () => {
    await withTestDb(async (db) => {
      const t = await seedToken(db);
      const personId = await seedParent(db, "person", t.userId, "all");
      const bodies = ["n1", "n2", "n3", "n4"];
      const ids: string[] = [];
      for (const [index, body] of bodies.entries()) {
        const res = await postNotes(
          db,
          noteRequest({
            token: t.token,
            url: "http://localhost/api/v1/notes",
            body: JSON.stringify({
              personId,
              body,
              ...(index === 1 ? { pinned: true } : {}),
            }),
          }),
          SIG(),
        );
        expect(res.status).toBe(201);
        ids.push(((await res.json()) as Record<string, unknown>).id as string);
      }

      const list = await getNotes(
        db,
        noteRequest({
          token: t.token,
          method: "GET",
          url: `http://localhost/api/v1/notes?personId=${personId}`,
        }),
        SIG(),
      );
      expect(list.status).toBe(200);
      const rows = (await list.json()) as Array<Record<string, unknown>>;
      expect(rows.map((r) => r.body)).toEqual(["n2", "n4", "n3", "n1"]);

      const deletedRow = await db
        .update(notes)
        .set({ deletedAt: new Date() })
        .where(eq(notes.id, ids[3] ?? ""))
        .returning({ id: notes.id });
      expect(deletedRow).toHaveLength(1);

      const afterDelete = await getNotes(
        db,
        noteRequest({
          token: t.token,
          method: "GET",
          url: `http://localhost/api/v1/notes?personId=${personId}`,
        }),
        SIG(),
      );
      expect(
        ((await afterDelete.json()) as Array<Record<string, unknown>>).map((r) => r.body),
      ).toEqual(["n2", "n3", "n1"]);
    });
  });

  test("applies start and limit", async () => {
    await withTestDb(async (db) => {
      const t = await seedToken(db);
      const personId = await seedParent(db, "person", t.userId, "all");
      for (const body of ["n1", "n2", "n3", "n4"]) {
        const res = await postNotes(
          db,
          noteRequest({ token: t.token, body: JSON.stringify({ personId, body }) }),
          SIG(),
        );
        expect(res.status).toBe(201);
      }

      const page0 = await getNotes(
        db,
        noteRequest({
          token: t.token,
          method: "GET",
          url: `http://localhost/api/v1/notes?personId=${personId}&start=0&limit=2`,
        }),
        SIG(),
      );
      expect((await page0.json()).map((r: Record<string, unknown>) => r.body)).toEqual([
        "n4",
        "n3",
      ]);

      const page1 = await getNotes(
        db,
        noteRequest({
          token: t.token,
          method: "GET",
          url: `http://localhost/api/v1/notes?personId=${personId}&start=2&limit=2`,
        }),
        SIG(),
      );
      expect((await page1.json()).map((r: Record<string, unknown>) => r.body)).toEqual([
        "n2",
        "n1",
      ]);
    });
  });

  test("query problems answer 400 E_API_005", async () => {
    await withTestDb(async (db) => {
      const t = await seedToken(db);
      const cases = [
        "http://localhost/api/v1/notes",
        `http://localhost/api/v1/notes?personId=${UUID_A}&dealId=${UUID_B}`,
        `http://localhost/api/v1/notes?personId=nope`,
        `http://localhost/api/v1/notes?personId=${UUID_A}&start=-1`,
        `http://localhost/api/v1/notes?personId=${UUID_A}&limit=0`,
        `http://localhost/api/v1/notes?personId=${UUID_A}&limit=501`,
        `http://localhost/api/v1/notes?personId=${UUID_A}&start=abc`,
      ];
      for (const url of cases) {
        const res = await getNotes(db, noteRequest({ token: t.token, method: "GET", url }), SIG());
        expect(res.status).toBe(400);
        expect((await errorBody(res)).error.id).toBe("E_API_005");
      }
    });
  });

  test("an invisible parent answers the same visibility error as the write paths", async () => {
    await withTestDb(async (db) => {
      const t = await seedToken(db);
      const other = await seedToken(db);
      const hiddenDeal = await seedParent(db, "deal", other.userId, "owner");

      const res = await getNotes(
        db,
        noteRequest({
          token: t.token,
          method: "GET",
          url: `http://localhost/api/v1/notes?dealId=${hiddenDeal}`,
        }),
        SIG(),
      );
      expect(res.status).toBe(404);
      expect((await errorBody(res)).error.id).toBe("E_DEAL_001");
    });
  });
});

describe("GET /api/v1/notes/{id}", () => {
  test("returns the note for a visible id", async () => {
    await withTestDb(async (db) => {
      const t = await seedToken(db);
      const personId = await seedParent(db, "person", t.userId, "all");
      const created = await postNotes(
        db,
        noteRequest({ token: t.token, body: JSON.stringify({ personId, body: "read me" }) }),
        SIG(),
      );
      const id = ((await created.json()) as Record<string, unknown>).id as string;

      const res = await getNote(db, noteRequest({ token: t.token, method: "GET" }), SIG(), id);
      expect(res.status).toBe(200);
      const record = (await res.json()) as Record<string, unknown>;
      expect(record.id).toBe(id);
      expect(record.body).toBe("read me");
      expect(record.entityType).toBe("person");
    });
  });

  test("a missing, deleted, or invisible note all answer the same 404 E_NOTE_001", async () => {
    await withTestDb(async (db) => {
      const t = await seedToken(db);
      const other = await seedToken(db);
      const personId = await seedParent(db, "person", t.userId, "all");
      const hiddenPerson = await seedParent(db, "person", other.userId, "owner");

      const created = await postNotes(
        db,
        noteRequest({ token: t.token, body: JSON.stringify({ personId, body: "bye" }) }),
        SIG(),
      );
      const id = ((await created.json()) as Record<string, unknown>).id as string;

      await db.update(notes).set({ deletedAt: new Date() }).where(eq(notes.id, id));

      const hiddenCreated = await postNotes(
        db,
        noteRequest({
          token: other.token,
          body: JSON.stringify({ personId: hiddenPerson, body: "secret" }),
        }),
        SIG(),
      );
      const hiddenId = ((await hiddenCreated.json()) as Record<string, unknown>).id as string;

      const missing = await getNote(
        db,
        noteRequest({ token: t.token, method: "GET" }),
        SIG(),
        UUID_A,
      );
      expect(missing.status).toBe(404);
      expect((await errorBody(missing)).error.id).toBe("E_NOTE_001");

      const deleted = await getNote(db, noteRequest({ token: t.token, method: "GET" }), SIG(), id);
      expect(deleted.status).toBe(404);
      expect((await errorBody(deleted)).error.id).toBe("E_NOTE_001");

      const invisible = await getNote(
        db,
        noteRequest({ token: t.token, method: "GET" }),
        SIG(),
        hiddenId,
      );
      expect(invisible.status).toBe(404);
      expect((await errorBody(invisible)).error.id).toBe("E_NOTE_001");
    });
  });
});

describe("PUT /api/v1/notes/{id}", () => {
  test("updates the body and leaves the pin unchanged when pinned is omitted", async () => {
    await withTestDb(async (db) => {
      const t = await seedToken(db);
      const personId = await seedParent(db, "person", t.userId, "all");
      const created = await postNotes(
        db,
        noteRequest({
          token: t.token,
          body: JSON.stringify({ personId, body: "before", pinned: true }),
        }),
        SIG(),
      );
      const id = ((await created.json()) as Record<string, unknown>).id as string;

      const res = await putNote(
        db,
        noteRequest({ token: t.token, method: "PUT", body: JSON.stringify({ body: "after" }) }),
        SIG(),
        id,
      );
      expect(res.status).toBe(200);
      const record = (await res.json()) as Record<string, unknown>;
      expect(record.body).toBe("after");
      expect(record.pinned).toBe(true);
    });
  });

  test("writes body and pinned in one update when both are given", async () => {
    await withTestDb(async (db) => {
      const t = await seedToken(db);
      const personId = await seedParent(db, "person", t.userId, "all");
      const created = await postNotes(
        db,
        noteRequest({ token: t.token, body: JSON.stringify({ personId, body: "before" }) }),
        SIG(),
      );
      const id = ((await created.json()) as Record<string, unknown>).id as string;

      const res = await putNote(
        db,
        noteRequest({
          token: t.token,
          method: "PUT",
          body: JSON.stringify({ body: "after", pinned: true }),
        }),
        SIG(),
        id,
      );
      expect(res.status).toBe(200);
      const record = (await res.json()) as Record<string, unknown>;
      expect(record.body).toBe("after");
      expect(record.pinned).toBe(true);
    });
  });

  test("an idempotent PUT still bumps updatedAt", async () => {
    await withTestDb(async (db) => {
      const t = await seedToken(db);
      const personId = await seedParent(db, "person", t.userId, "all");
      const created = await postNotes(
        db,
        noteRequest({ token: t.token, body: JSON.stringify({ personId, body: "same" }) }),
        SIG(),
      );
      const createdRecord = (await created.json()) as Record<string, unknown>;
      const id = createdRecord.id as string;
      const before = createdRecord.updatedAt as string;

      const res = await putNote(
        db,
        noteRequest({ token: t.token, method: "PUT", body: JSON.stringify({ body: "same" }) }),
        SIG(),
        id,
      );
      expect(res.status).toBe(200);
      const after = ((await res.json()) as Record<string, unknown>).updatedAt as string;
      expect(new Date(after).getTime()).toBeGreaterThan(new Date(before).getTime());
    });
  });

  test("a parent field answers 400 E_NOTE_002 and a missing or invisible note answers 404 E_NOTE_001", async () => {
    await withTestDb(async (db) => {
      const t = await seedToken(db);
      const other = await seedToken(db);
      const personId = await seedParent(db, "person", t.userId, "all");
      const hiddenPerson = await seedParent(db, "person", other.userId, "owner");

      const created = await postNotes(
        db,
        noteRequest({ token: t.token, body: JSON.stringify({ personId, body: "keep" }) }),
        SIG(),
      );
      const id = ((await created.json()) as Record<string, unknown>).id as string;
      const hiddenCreated = await postNotes(
        db,
        noteRequest({
          token: other.token,
          body: JSON.stringify({ personId: hiddenPerson, body: "secret" }),
        }),
        SIG(),
      );
      const hiddenId = ((await hiddenCreated.json()) as Record<string, unknown>).id as string;

      for (const field of ["personId", "dealId", "orgId", "leadId"]) {
        const res = await putNote(
          db,
          noteRequest({
            token: t.token,
            method: "PUT",
            body: JSON.stringify({ body: "x", [field]: UUID_A }),
          }),
          SIG(),
          id,
        );
        expect(res.status).toBe(400);
        expect((await errorBody(res)).error.id).toBe("E_NOTE_002");
      }

      const missing = await putNote(
        db,
        noteRequest({ token: t.token, method: "PUT", body: JSON.stringify({ body: "x" }) }),
        SIG(),
        UUID_A,
      );
      expect(missing.status).toBe(404);
      expect((await errorBody(missing)).error.id).toBe("E_NOTE_001");

      const invisible = await putNote(
        db,
        noteRequest({ token: t.token, method: "PUT", body: JSON.stringify({ body: "x" }) }),
        SIG(),
        hiddenId,
      );
      expect(invisible.status).toBe(404);
      expect((await errorBody(invisible)).error.id).toBe("E_NOTE_001");
      expect(
        (await getNote(db, noteRequest({ token: t.token, method: "GET" }), SIG(), hiddenId)).status,
      ).toBe(404);
    });
  });

  test("an empty or too long body answers 400 E_NOTE_002", async () => {
    await withTestDb(async (db) => {
      const t = await seedToken(db);
      const personId = await seedParent(db, "person", t.userId, "all");
      const created = await postNotes(
        db,
        noteRequest({ token: t.token, body: JSON.stringify({ personId, body: "keep" }) }),
        SIG(),
      );
      const id = ((await created.json()) as Record<string, unknown>).id as string;

      for (const body of ["", "a".repeat(50_001)]) {
        const res = await putNote(
          db,
          noteRequest({ token: t.token, method: "PUT", body: JSON.stringify({ body }) }),
          SIG(),
          id,
        );
        expect(res.status).toBe(400);
        expect((await errorBody(res)).error.id).toBe("E_NOTE_002");
      }
    });
  });
});

describe("notes API edge cases", () => {
  test("a malformed note id answers the same 404 as a missing note", async () => {
    await withTestDb(async (db) => {
      const { token } = await seedToken(db, ["read", "write"]);
      const read = await getNote(db, noteRequest({ method: "GET", token }), SIG(), "nope");
      const write = await putNote(
        db,
        noteRequest({ method: "PUT", token, body: JSON.stringify({ body: "x" }) }),
        SIG(),
        "nope",
      );
      for (const res of [read, write]) {
        expect(res.status).toBe(404);
        expect((await errorBody(res)).error.id).toBe("E_NOTE_001");
      }
    });
  });

  test("paging returns every note once when many share a creation time", async () => {
    await withTestDb(async (db) => {
      const { userId, token } = await seedToken(db, ["read"]);
      const personId = await seedParent(db, "person", userId, "all");
      await db.execute(sql`
        insert into notes (entity_type, entity_id, body, author_id, created_at)
        select 'person', ${personId}, 'n' || g, ${userId}, '2026-01-01' from generate_series(1, 300) g
      `);
      const ids: string[] = [];
      for (let start = 0; start < 300; start += 20) {
        const url = `http://localhost/api/v1/notes?personId=${personId}&start=${start}&limit=20`;
        const res = await getNotes(db, noteRequest({ method: "GET", url, token }), SIG());
        for (const note of (await res.json()) as Array<{ id: string }>) ids.push(note.id);
      }
      expect(ids).toHaveLength(300);
      expect(new Set(ids).size).toBe(300);
    });
  });
});

describe("mentions through the notes API", () => {
  test("a create with a mention notifies the mentioned user", async () => {
    await withTestDb(async (db) => {
      const t = await seedToken(db);
      const mentioned = await seedUser(db);
      const dealId = await seedParent(db, "deal", t.userId, "all");

      const res = await postNotes(
        db,
        noteRequest({
          token: t.token,
          body: JSON.stringify({ dealId, body: `hello @[${mentioned.name}](${mentioned.id})` }),
        }),
        SIG(),
      );
      expect(res.status).toBe(201);

      const mentionRows = await db
        .select()
        .from(mentions)
        .where(eq(mentions.mentionedUserId, mentioned.id));
      expect(mentionRows).toHaveLength(1);

      const notifRows = await db
        .select()
        .from(notifications)
        .where(eq(notifications.userId, mentioned.id));
      expect(notifRows).toHaveLength(1);
      expect(notifRows[0]?.type).toBe("mention");
    });
  });

  test("a PUT notifies only users newly mentioned by the edit", async () => {
    await withTestDb(async (db) => {
      const t = await seedToken(db);
      const kept = await seedUser(db);
      const added = await seedUser(db);
      const dealId = await seedParent(db, "deal", t.userId, "all");

      const created = await postNotes(
        db,
        noteRequest({
          token: t.token,
          body: JSON.stringify({ dealId, body: `first @[${kept.name}](${kept.id})` }),
        }),
        SIG(),
      );
      expect(created.status).toBe(201);
      const id = ((await created.json()) as Record<string, unknown>).id as string;

      const res = await putNote(
        db,
        noteRequest({
          token: t.token,
          method: "PUT",
          body: JSON.stringify({
            body: `first @[${kept.name}](${kept.id}) second @[${added.name}](${added.id})`,
          }),
        }),
        SIG(),
        id,
      );
      expect(res.status).toBe(200);

      const keptRows = await db
        .select()
        .from(mentions)
        .where(eq(mentions.mentionedUserId, kept.id));
      expect(keptRows).toHaveLength(1);
      const keptNotifs = await db
        .select()
        .from(notifications)
        .where(eq(notifications.userId, kept.id));
      expect(keptNotifs).toHaveLength(1);

      const addedRows = await db
        .select()
        .from(mentions)
        .where(eq(mentions.mentionedUserId, added.id));
      expect(addedRows).toHaveLength(1);
      const addedNotifs = await db
        .select()
        .from(notifications)
        .where(eq(notifications.userId, added.id));
      expect(addedNotifs).toHaveLength(1);
    });
  });

  test("a mention of a user who cannot see the parent creates no notification", async () => {
    await withTestDb(async (db) => {
      const t = await seedToken(db);
      const outsider = await seedUser(db);
      const dealId = await seedParent(db, "deal", t.userId, "owner");

      const res = await postNotes(
        db,
        noteRequest({
          token: t.token,
          body: JSON.stringify({ dealId, body: `psst @[${outsider.name}](${outsider.id})` }),
        }),
        SIG(),
      );
      expect(res.status).toBe(201);

      const notifRows = await db
        .select()
        .from(notifications)
        .where(eq(notifications.userId, outsider.id));
      expect(notifRows).toHaveLength(0);
    });
  });
});
