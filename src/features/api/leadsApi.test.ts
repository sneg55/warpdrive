import { eq, sql } from "drizzle-orm";
import { describe, expect, test } from "vitest";
import { leads, permissionSets } from "@/db/schema";
import { withTestDb } from "@/db/testing";
import { seedUser } from "@/db/testing/factories";
import { withLoggedTestDb } from "@/db/testing/queryLog";
import { makeTestDb } from "@/test/db";
import { postLeads } from "./leadsApi";
import { getPersons, postPersons } from "./personsApi";
import { createApiToken } from "./tokensRepo";

const SIG = (): AbortSignal => AbortSignal.timeout(10_000);

interface ApiErrorBody {
  ok: boolean;
  error: { id: string; message: string };
}

async function errorBody(res: Response): Promise<ApiErrorBody> {
  return (await res.json()) as ApiErrorBody;
}

interface LeadOptions {
  token?: string;
  bearer?: string;
  body: string;
  contentType?: string;
}

function leadRequest(opts: LeadOptions): Request {
  const headers = new Headers();
  headers.set("content-type", opts.contentType ?? "application/json");
  if (opts.token !== undefined) headers.set("x-api-token", opts.token);
  if (opts.bearer !== undefined) headers.set("authorization", `Bearer ${opts.bearer}`);
  return new Request("http://localhost/api/v1/leads", { method: "POST", headers, body: opts.body });
}

interface SeededCreator {
  userId: string;
  token: string;
}

async function seedLeadCreator(
  db: Parameters<Parameters<typeof withTestDb>[0]>[0],
  flags: Record<string, boolean>,
): Promise<SeededCreator> {
  const [permissionSet] = await db
    .insert(permissionSets)
    .values({ name: `Lead creator ${Math.random().toString(36).slice(2)}`, flags })
    .returning();
  const user = await seedUser(db, { permissionSetId: permissionSet?.id });
  const created = await createApiToken(
    db,
    { userId: user.id, name: "Lead form", createdBy: user.id },
    SIG(),
  );
  if (!created.ok) throw new Error("token creation failed");
  return { userId: user.id, token: created.value.token };
}

describe("POST /api/v1/leads", () => {
  test("without a token it answers 401", async () => {
    await withTestDb(async (db) => {
      const res = await postLeads(db, leadRequest({ body: JSON.stringify({ title: "X" }) }), SIG());
      expect(res.status).toBe(401);
      const body = await errorBody(res);
      expect(body.error.id).toBe("E_API_001");
    });
  });

  test("a read-only token answers 403 E_API_003", async () => {
    await withTestDb(async (db) => {
      const user = await seedUser(db);
      const created = await createApiToken(
        db,
        { userId: user.id, name: "Reader", scopes: ["read"], createdBy: user.id },
        SIG(),
      );
      expect(created.ok).toBe(true);
      if (!created.ok) return;
      const res = await postLeads(
        db,
        leadRequest({ bearer: created.value.token, body: JSON.stringify({ title: "X" }) }),
        SIG(),
      );
      expect(res.status).toBe(403);
      const body = await errorBody(res);
      expect(body.error.id).toBe("E_API_003");
    });
  });

  test("a non-JSON content type answers 415 E_API_004", async () => {
    await withTestDb(async (db) => {
      const creator = await seedLeadCreator(db, { "deal.create": true });
      const res = await postLeads(
        db,
        leadRequest({
          token: creator.token,
          body: JSON.stringify({ title: "X" }),
          contentType: "text/plain",
        }),
        SIG(),
      );
      expect(res.status).toBe(415);
      const body = await errorBody(res);
      expect(body.error.id).toBe("E_API_004");
    });
  });

  test("malformed JSON answers 400 E_API_006", async () => {
    await withTestDb(async (db) => {
      const creator = await seedLeadCreator(db, { "deal.create": true });
      const res = await postLeads(
        db,
        leadRequest({ token: creator.token, body: "{not json" }),
        SIG(),
      );
      expect(res.status).toBe(400);
      const body = await errorBody(res);
      expect(body.error.id).toBe("E_API_006");
    });
  });

  test("an invalid body answers 400 with the lead create input id", async () => {
    await withTestDb(async (db) => {
      const creator = await seedLeadCreator(db, { "deal.create": true });
      const res = await postLeads(
        db,
        leadRequest({ token: creator.token, body: JSON.stringify({}) }),
        SIG(),
      );
      expect(res.status).toBe(400);
      const body = await errorBody(res);
      expect(body.error.id).toBe("E_LEAD_010");
    });
  });

  test("a user without the lead creation capability answers 403 E_PERM_001", async () => {
    await withTestDb(async (db) => {
      const user = await seedUser(db);
      const created = await createApiToken(
        db,
        { userId: user.id, name: "No capability", createdBy: user.id },
        SIG(),
      );
      expect(created.ok).toBe(true);
      if (!created.ok) return;
      const res = await postLeads(
        db,
        leadRequest({ token: created.value.token, body: JSON.stringify({ title: "X" }) }),
        SIG(),
      );
      expect(res.status).toBe(403);
      const body = await errorBody(res);
      expect(body.error.id).toBe("E_PERM_001");
    });
  });

  test("a personId the bound user cannot see answers 404 E_CONTACT_001", async () => {
    await withTestDb(async (db) => {
      const stranger = await seedLeadCreator(db, { "contact.create": true });
      const posted = await postPersons(
        db,
        new Request("http://localhost/api/v1/persons", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-api-token": stranger.token,
          },
          body: JSON.stringify({
            name: "Hidden Jane",
            emails: [{ label: "form", value: "hidden@example.com" }],
          }),
        }),
        SIG(),
      );
      expect(posted.status).toBe(201);
      const person = (await posted.json()) as { id: string };

      const creator = await seedLeadCreator(db, { "deal.create": true });
      const res = await postLeads(
        db,
        leadRequest({
          token: creator.token,
          body: JSON.stringify({ title: "X", personId: person.id }),
        }),
        SIG(),
      );
      expect(res.status).toBe(404);
      const body = await errorBody(res);
      expect(body.error.id).toBe("E_CONTACT_001");
    });
  });

  test("an unknown ownerId answers 404 E_USER_001", async () => {
    await withTestDb(async (db) => {
      const creator = await seedLeadCreator(db, {
        "deal.create": true,
        "deal.changeOwner_any": true,
      });
      const res = await postLeads(
        db,
        leadRequest({
          token: creator.token,
          body: JSON.stringify({
            title: "Placeholder owner",
            ownerId: "3fa85f64-5717-4562-b3fc-2c963f66afa6",
          }),
        }),
        SIG(),
      );
      expect(res.status).toBe(404);
      const body = await errorBody(res);
      expect(body.error.id).toBe("E_USER_001");
    });
  });

  test("placeholder custom field keys are ignored and do not block creation", async () => {
    await withTestDb(async (db) => {
      const creator = await seedLeadCreator(db, { "deal.create": true });
      const res = await postLeads(
        db,
        leadRequest({
          token: creator.token,
          body: JSON.stringify({
            title: "Placeholder custom fields",
            customFields: { additionalProp1: "string" },
          }),
        }),
        SIG(),
      );
      expect(res.status).toBe(201);
    });
  });

  test("a valid body creates the lead as the bound user with the api source origin", async () => {
    await withTestDb(async (db) => {
      const creator = await seedLeadCreator(db, { "deal.create": true });
      const res = await postLeads(
        db,
        leadRequest({ token: creator.token, body: JSON.stringify({ title: "Contact form" }) }),
        SIG(),
      );
      expect(res.status).toBe(201);
      const body = (await res.json()) as { id: string; title: string; sourceOrigin: string };
      expect(body.title).toBe("Contact form");

      const [row] = await db.select().from(leads).where(eq(leads.id, body.id));
      expect(row?.sourceOrigin).toBe("api");
      expect(row?.ownerId).toBe(creator.userId);
    });
  });

  test("a caller supplied source origin wins over the api default", async () => {
    await withTestDb(async (db) => {
      const creator = await seedLeadCreator(db, { "deal.create": true });
      const res = await postLeads(
        db,
        leadRequest({
          token: creator.token,
          body: JSON.stringify({ title: "Contact form", sourceOrigin: "contact_form" }),
        }),
        SIG(),
      );
      expect(res.status).toBe(201);
      const body = (await res.json()) as { id: string };
      const [row] = await db.select().from(leads).where(eq(leads.id, body.id));
      expect(row?.sourceOrigin).toBe("contact_form");
    });
  });

  test("a lead created for another owner is answered with created true and no record", async () => {
    await withTestDb(async (db) => {
      const other = await seedUser(db, { name: "Other owner" });
      const creator = await seedLeadCreator(db, {
        "deal.create": true,
        "deal.changeOwner_any": true,
      });
      const res = await postLeads(
        db,
        leadRequest({
          token: creator.token,
          body: JSON.stringify({ title: "Someone else's lead", ownerId: other.id }),
        }),
        SIG(),
      );
      expect(res.status).toBe(201);
      expect(await res.json()).toEqual({ created: true });
    });
  });

  test("a failed visibility read after the insert leaves no lead behind", async () => {
    const h = await makeTestDb();
    try {
      const creator = await seedLeadCreator(h.db, { "deal.create": true });
      const textOf = (arg: unknown): string | null => {
        if (typeof arg === "string") return arg;
        if (
          arg !== null &&
          typeof arg === "object" &&
          typeof (arg as { text?: unknown }).text === "string"
        ) {
          return (arg as { text: string }).text;
        }
        return null;
      };
      const probe = (arg: unknown, insertSeen: { value: boolean }): boolean => {
        const text = textOf(arg);
        if (text === null) return false;
        if (text.includes("insert into") && text.includes('"leads"')) {
          insertSeen.value = true;
          return false;
        }
        return insertSeen.value && text.includes('from "leads"');
      };
      const state = { value: false };
      const rejectProbe = (): Promise<never> =>
        Promise.reject(new Error("probe: visibility read failed"));
      const originalPoolQuery = h.pool.query.bind(h.pool);
      const originalConnect = h.pool.connect.bind(h.pool);
      const wrapQuery = (client: { query: unknown }): void => {
        const original = (client.query as (...args: unknown[]) => unknown).bind(client);
        client.query = (...args: unknown[]) => {
          if (probe(args[0], state)) return rejectProbe();
          return original(...args);
        };
      };
      wrapQuery(h.pool);
      h.pool.connect = ((...args: unknown[]) => {
        const result = (originalConnect as (...a: unknown[]) => unknown)(...args);
        if (
          result !== null &&
          typeof result === "object" &&
          typeof (result as Promise<unknown>).then === "function"
        ) {
          return (result as Promise<unknown>).then((client) => {
            wrapQuery(client as { query: unknown });
            return client;
          });
        }
        return result;
      }) as unknown as typeof h.pool.connect;
      const res = await postLeads(
        h.db,
        leadRequest({ token: creator.token, body: JSON.stringify({ title: "Orphan probe" }) }),
        SIG(),
      );
      expect(res.status).toBe(500);
      const counted = await originalPoolQuery("select count(*)::int as n from leads");
      expect(counted.rows[0]).toEqual({ n: 0 });
    } finally {
      await h.close();
    }
  });

  test("the visibility check commits in the same transaction as the insert", async () => {
    await withLoggedTestDb(async (db, _params, queries) => {
      const creator = await seedLeadCreator(db, { "deal.create": true });
      const res = await postLeads(
        db,
        leadRequest({ token: creator.token, body: JSON.stringify({ title: "Contact form" }) }),
        SIG(),
      );
      expect(res.status).toBe(201);
      const insertIdx = queries.findIndex(
        (q) => q.includes("insert into") && q.includes('"leads"'),
      );
      const checkIdx = queries.findIndex((q, i) => i > insertIdx && q.includes('from "leads"'));
      const commitIdx = queries.findIndex((q, i) => i > checkIdx && q.startsWith("commit"));
      expect(insertIdx).toBeGreaterThanOrEqual(0);
      expect(checkIdx).toBeGreaterThan(insertIdx);
      expect(commitIdx).toBeGreaterThan(checkIdx);
    });
  });

  test("a database error still answers 500 with the JSON error envelope", async () => {
    await withTestDb(async (db) => {
      const creator = await seedLeadCreator(db, { "deal.create": true });
      await db.execute(
        sql.raw(
          "ALTER TABLE leads ADD CONSTRAINT probe_reject CHECK (title <> 'Rejected by constraint')",
        ),
      );
      const res = await postLeads(
        db,
        leadRequest({
          token: creator.token,
          body: JSON.stringify({ title: "Rejected by constraint" }),
        }),
        SIG(),
      );
      expect(res.status).toBe(500);
      const body = await errorBody(res);
      expect(body.ok).toBe(false);
      expect(body.error.id).toBe("E_DB_003");
      expect(body.error.message.length).toBeGreaterThan(0);
    });
  });

  test("the contact form flow works end to end", async () => {
    await withTestDb(async (db) => {
      const creator = await seedLeadCreator(db, { "deal.create": true, "contact.create": true });
      const headers = { "x-api-token": creator.token };
      const search = new Request("http://localhost/api/v1/persons?email=flow@example.com", {
        method: "GET",
        headers,
      });
      const initial = await getPersons(db, search, SIG());
      expect(await initial.json()).toEqual([]);

      const createdPerson = await postPersons(
        db,
        new Request("http://localhost/api/v1/persons", {
          method: "POST",
          headers: { ...headers, "content-type": "application/json" },
          body: JSON.stringify({
            name: "Flow Jane",
            emails: [{ label: "form", value: "flow@example.com" }],
          }),
        }),
        SIG(),
      );
      expect(createdPerson.status).toBe(201);
      const person = (await createdPerson.json()) as { id: string };

      const res = await postLeads(
        db,
        leadRequest({
          token: creator.token,
          body: JSON.stringify({
            title: "Contact form: Flow Jane",
            personId: person.id,
            sourceOrigin: "contact_form",
          }),
        }),
        SIG(),
      );
      expect(res.status).toBe(201);
      const lead = (await res.json()) as { id: string; personId: string | null };
      expect(lead.personId).toBe(person.id);

      const [row] = await db.select().from(leads).where(eq(leads.id, lead.id));
      expect(row?.personId).toBe(person.id);
    });
  });
});
