import { eq } from "drizzle-orm";
import { describe, expect, test } from "vitest";
import { persons } from "@/db/schema";
import { withTestDb } from "@/db/testing";
import { seedUser } from "@/db/testing/factories";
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

interface PostOptions {
  token?: string;
  bearer?: string;
  body: string;
  contentType?: string;
}

function postRequest(opts: PostOptions): Request {
  const headers = new Headers();
  headers.set("content-type", opts.contentType ?? "application/json");
  if (opts.token !== undefined) headers.set("x-api-token", opts.token);
  if (opts.bearer !== undefined) headers.set("authorization", `Bearer ${opts.bearer}`);
  return new Request("http://localhost/api/v1/persons", {
    method: "POST",
    headers,
    body: opts.body,
  });
}

function getRequest(opts: { token?: string; query?: string }): Request {
  const headers = new Headers();
  if (opts.token !== undefined) headers.set("x-api-token", opts.token);
  return new Request(`http://localhost/api/v1/persons${opts.query ?? ""}`, {
    method: "GET",
    headers,
  });
}

describe("GET /api/v1/persons", () => {
  test("without a token it answers 401", async () => {
    await withTestDb(async (db) => {
      const res = await getPersons(db, getRequest({}), SIG());
      expect(res.status).toBe(401);
      const body = await errorBody(res);
      expect(body.error.id).toBe("E_API_001");
    });
  });

  test("a write-only token answers 403 E_API_003", async () => {
    await withTestDb(async (db) => {
      const user = await seedUser(db);
      const created = await createApiToken(
        db,
        { userId: user.id, name: "Writer", scopes: ["write"], createdBy: user.id },
        SIG(),
      );
      expect(created.ok).toBe(true);
      if (!created.ok) return;
      const res = await getPersons(
        db,
        getRequest({ token: created.value.token, query: "?email=jane@example.com" }),
        SIG(),
      );
      expect(res.status).toBe(403);
      const body = await errorBody(res);
      expect(body.error.id).toBe("E_API_003");
    });
  });

  test("a missing email parameter answers 400 E_API_005", async () => {
    await withTestDb(async (db) => {
      const user = await seedUser(db);
      const created = await createApiToken(
        db,
        { userId: user.id, name: "Reader", scopes: ["read"], createdBy: user.id },
        SIG(),
      );
      expect(created.ok).toBe(true);
      if (!created.ok) return;
      const res = await getPersons(db, getRequest({ token: created.value.token }), SIG());
      expect(res.status).toBe(400);
      const body = await errorBody(res);
      expect(body.error.id).toBe("E_API_005");
    });
  });

  test("an invalid email answers 400 E_API_005", async () => {
    await withTestDb(async (db) => {
      const user = await seedUser(db);
      const created = await createApiToken(
        db,
        { userId: user.id, name: "Reader", scopes: ["read"], createdBy: user.id },
        SIG(),
      );
      expect(created.ok).toBe(true);
      if (!created.ok) return;
      const res = await getPersons(
        db,
        getRequest({
          token: created.value.token,
          query: `?email=${encodeURIComponent("not-an-email")}`,
        }),
        SIG(),
      );
      expect(res.status).toBe(400);
      const body = await errorBody(res);
      expect(body.error.id).toBe("E_API_005");
    });
  });

  test("a padded mixed-case address matches the stored person", async () => {
    await withTestDb(async (db) => {
      const user = await seedUser(db);
      const created = await createApiToken(
        db,
        { userId: user.id, name: "Form", createdBy: user.id },
        SIG(),
      );
      expect(created.ok).toBe(true);
      if (!created.ok) return;
      const posted = await postPersons(
        db,
        postRequest({
          token: created.value.token,
          body: JSON.stringify({
            name: "Jane Doe",
            emails: [{ label: "form", value: "Jane@Example.com" }],
          }),
        }),
        SIG(),
      );
      expect(posted.status).toBe(201);

      const res = await getPersons(
        db,
        getRequest({
          token: created.value.token,
          query: `?email=${encodeURIComponent(" jane@example.com ")}`,
        }),
        SIG(),
      );
      expect(res.status).toBe(200);
      const rows = (await res.json()) as Array<{ name: string; primaryEmail: string | null }>;
      expect(rows.length).toBe(1);
      expect(rows[0]?.name).toBe("Jane Doe");
    });
  });

  test("no match answers 200 with an empty array", async () => {
    await withTestDb(async (db) => {
      const user = await seedUser(db);
      const created = await createApiToken(
        db,
        { userId: user.id, name: "Reader", scopes: ["read"], createdBy: user.id },
        SIG(),
      );
      expect(created.ok).toBe(true);
      if (!created.ok) return;
      const res = await getPersons(
        db,
        getRequest({ token: created.value.token, query: "?email=nobody@example.com" }),
        SIG(),
      );
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual([]);
    });
  });

  test("persons invisible to the bound user are excluded from the results", async () => {
    await withTestDb(async (db) => {
      const owner = await seedUser(db, { name: "Owner" });
      const stranger = await seedUser(db, { name: "Stranger" });
      const ownerToken = await createApiToken(
        db,
        { userId: owner.id, name: "Owner form", createdBy: owner.id },
        SIG(),
      );
      const strangerToken = await createApiToken(
        db,
        { userId: stranger.id, name: "Stranger reader", scopes: ["read"], createdBy: stranger.id },
        SIG(),
      );
      expect(ownerToken.ok && strangerToken.ok).toBe(true);
      if (!ownerToken.ok || !strangerToken.ok) return;

      const posted = await postPersons(
        db,
        postRequest({
          token: ownerToken.value.token,
          body: JSON.stringify({
            name: "Private Jane",
            emails: [{ label: "form", value: "private@example.com" }],
          }),
        }),
        SIG(),
      );
      expect(posted.status).toBe(201);

      const asStranger = await getPersons(
        db,
        getRequest({ token: strangerToken.value.token, query: "?email=private@example.com" }),
        SIG(),
      );
      expect(asStranger.status).toBe(200);
      expect(await asStranger.json()).toEqual([]);

      const asOwner = await getPersons(
        db,
        getRequest({ token: ownerToken.value.token, query: "?email=private@example.com" }),
        SIG(),
      );
      expect(asOwner.status).toBe(200);
      const rows = (await asOwner.json()) as Array<{ name: string }>;
      expect(rows.map((row) => row.name)).toEqual(["Private Jane"]);
    });
  });
});

const validBody = JSON.stringify({
  name: "Jane Doe",
  emails: [{ label: "form", value: "jane@example.com" }],
});

describe("POST /api/v1/persons", () => {
  test("without a token it answers 401 with the E_API_001 body", async () => {
    await withTestDb(async (db) => {
      const res = await postPersons(db, postRequest({ body: validBody }), SIG());
      expect(res.status).toBe(401);
      const body = await errorBody(res);
      expect(body.ok).toBe(false);
      expect(body.error.id).toBe("E_API_001");
      expect(body.error.message.length).toBeGreaterThan(0);
    });
  });

  test("a read-only token using the bearer form answers 403 E_API_003", async () => {
    await withTestDb(async (db) => {
      const user = await seedUser(db);
      const created = await createApiToken(
        db,
        { userId: user.id, name: "Reader", scopes: ["read"], createdBy: user.id },
        SIG(),
      );
      expect(created.ok).toBe(true);
      if (!created.ok) return;
      const res = await postPersons(
        db,
        postRequest({ bearer: created.value.token, body: validBody }),
        SIG(),
      );
      expect(res.status).toBe(403);
      const body = await errorBody(res);
      expect(body.error.id).toBe("E_API_003");
    });
  });

  test("a non-JSON content type answers 415 E_API_004", async () => {
    await withTestDb(async (db) => {
      const user = await seedUser(db);
      const created = await createApiToken(
        db,
        { userId: user.id, name: "Form", createdBy: user.id },
        SIG(),
      );
      expect(created.ok).toBe(true);
      if (!created.ok) return;
      const res = await postPersons(
        db,
        postRequest({ token: created.value.token, body: validBody, contentType: "text/plain" }),
        SIG(),
      );
      expect(res.status).toBe(415);
      const body = await errorBody(res);
      expect(body.error.id).toBe("E_API_004");
    });
  });

  test("malformed JSON answers 400 E_API_006", async () => {
    await withTestDb(async (db) => {
      const user = await seedUser(db);
      const created = await createApiToken(
        db,
        { userId: user.id, name: "Form", createdBy: user.id },
        SIG(),
      );
      expect(created.ok).toBe(true);
      if (!created.ok) return;
      const res = await postPersons(
        db,
        postRequest({ token: created.value.token, body: "{not json" }),
        SIG(),
      );
      expect(res.status).toBe(400);
      const body = await errorBody(res);
      expect(body.error.id).toBe("E_API_006");
    });
  });

  test("an invalid body answers 400 with the contact input id", async () => {
    await withTestDb(async (db) => {
      const user = await seedUser(db);
      const created = await createApiToken(
        db,
        { userId: user.id, name: "Form", createdBy: user.id },
        SIG(),
      );
      expect(created.ok).toBe(true);
      if (!created.ok) return;
      const res = await postPersons(
        db,
        postRequest({ token: created.value.token, body: JSON.stringify({ emails: [] }) }),
        SIG(),
      );
      expect(res.status).toBe(400);
      const body = await errorBody(res);
      expect(body.error.id).toBe("E_CONTACT_010");
    });
  });

  test("a valid body creates the person as the bound user and returns 201 with the record", async () => {
    await withTestDb(async (db) => {
      const user = await seedUser(db);
      const created = await createApiToken(
        db,
        { userId: user.id, name: "Form", createdBy: user.id },
        SIG(),
      );
      expect(created.ok).toBe(true);
      if (!created.ok) return;

      const res = await postPersons(
        db,
        postRequest({ token: created.value.token, body: validBody }),
        SIG(),
      );
      expect(res.status).toBe(201);
      const body = (await res.json()) as { id: string; name: string; primaryEmail: string | null };
      expect(body.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
      expect(body.name).toBe("Jane Doe");
      expect(body.primaryEmail).toBe("jane@example.com");

      const [row] = await db.select().from(persons).where(eq(persons.id, body.id));
      expect(row?.ownerId).toBe(user.id);
      expect(row?.primaryEmail).toBe("jane@example.com");
    });
  });
});
