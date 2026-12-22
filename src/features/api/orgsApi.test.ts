import { describe, expect, test } from "vitest";
import { API_RESPONSE_CACHE_CONTROL } from "@/constants/apiResponse";
import { customFieldDefs, organizations } from "@/db/schema";
import { withTestDb } from "@/db/testing";
import { seedUser } from "@/db/testing/factories";
import { getOrganizations, patchOrganization, postOrganizations } from "./orgsApi";
import { createApiToken } from "./tokensRepo";

const SIG = (): AbortSignal => AbortSignal.timeout(10_000);

interface ApiErrorBody {
  ok: boolean;
  error: { id: string; message: string };
}

async function errorBody(res: Response): Promise<ApiErrorBody> {
  return (await res.json()) as ApiErrorBody;
}

function tokenHeaders(token?: string): Headers {
  const headers = new Headers();
  headers.set("content-type", "application/json");
  if (token !== undefined) headers.set("x-api-token", token);
  return headers;
}

function getRequest(opts: { token?: string; query?: string }): Request {
  return new Request(`http://localhost/api/v1/organizations${opts.query ?? ""}`, {
    method: "GET",
    headers: tokenHeaders(opts.token),
  });
}

function postRequest(opts: { token?: string; body: string; contentType?: string }): Request {
  const headers = tokenHeaders(opts.token);
  if (opts.contentType !== undefined) headers.set("content-type", opts.contentType);
  return new Request("http://localhost/api/v1/organizations", {
    method: "POST",
    headers,
    body: opts.body,
  });
}

function patchRequest(opts: { id: string; token?: string; body: string }): Request {
  return new Request(`http://localhost/api/v1/organizations/${opts.id}`, {
    method: "PATCH",
    headers: tokenHeaders(opts.token),
    body: opts.body,
  });
}

interface SeededTokenUser {
  userId: string;
  token: string;
}

async function seedTokenUser(
  db: Parameters<Parameters<typeof withTestDb>[0]>[0],
  overrides?: { isAdmin?: boolean; flags?: Record<string, boolean> },
): Promise<SeededTokenUser> {
  let permissionSetId: string | undefined;
  if (overrides?.flags !== undefined) {
    const [set] = await db
      .insert((await import("@/db/schema")).permissionSets)
      .values({ name: "Org tester", flags: overrides.flags })
      .returning();
    permissionSetId = set?.id;
  }
  const user = await seedUser(db, { isAdmin: overrides?.isAdmin === true, permissionSetId });
  const created = await createApiToken(
    db,
    { userId: user.id, name: "Orgs", createdBy: user.id },
    SIG(),
  );
  if (!created.ok) throw new Error("token creation failed");
  return { userId: user.id, token: created.value.token };
}

async function seedOrg(
  db: Parameters<Parameters<typeof withTestDb>[0]>[0],
  ownerId: string,
  name: string,
  overrides?: { visibilityLevel?: "all" | "owner"; customFields?: Record<string, unknown> },
): Promise<string> {
  const [row] = await db
    .insert(organizations)
    .values({
      name,
      ownerId,
      visibilityLevel: overrides?.visibilityLevel ?? "all",
      customFields: overrides?.customFields ?? {},
    })
    .returning();
  if (row === undefined) throw new Error("seedOrg: insert returned no rows");
  return row.id;
}

describe("GET /api/v1/organizations", () => {
  test("without a token it answers 401", async () => {
    await withTestDb(async (db) => {
      const res = await getOrganizations(db, getRequest({ query: "?name=acme" }), SIG());
      expect(res.status).toBe(401);
      expect((await errorBody(res)).error.id).toBe("E_API_001");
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
      if (!created.ok) throw new Error("token creation failed");
      const res = await getOrganizations(
        db,
        getRequest({ token: created.value.token, query: "?name=acme" }),
        SIG(),
      );
      expect(res.status).toBe(403);
      expect((await errorBody(res)).error.id).toBe("E_API_003");
    });
  });

  test("a missing, empty, or overlong name parameter answers 400 E_API_005", async () => {
    await withTestDb(async (db) => {
      const { token } = await seedTokenUser(db, { isAdmin: true });
      for (const query of ["", "?name=", `?name=${"a".repeat(256)}`]) {
        const res = await getOrganizations(db, getRequest({ token, query }), SIG());
        expect(res.status).toBe(400);
        expect((await errorBody(res)).error.id).toBe("E_API_005");
      }
    });
  });

  test("an unknown query parameter answers 400 E_API_005 and is never ignored", async () => {
    await withTestDb(async (db) => {
      const { token } = await seedTokenUser(db, { isAdmin: true });
      for (const query of ["?name=acme&domain=example.com", "?term=acme"]) {
        const res = await getOrganizations(db, getRequest({ token, query }), SIG());
        expect(res.status).toBe(400);
        expect((await errorBody(res)).error.id).toBe("E_API_005");
      }
    });
  });

  test("bad start or limit answers 400 E_API_005", async () => {
    await withTestDb(async (db) => {
      const { token } = await seedTokenUser(db, { isAdmin: true });
      for (const query of [
        "?name=acme&start=-1",
        "?name=acme&limit=0",
        "?name=acme&limit=501",
        "?name=acme&limit=abc",
      ]) {
        const res = await getOrganizations(db, getRequest({ token, query }), SIG());
        expect(res.status).toBe(400);
        expect((await errorBody(res)).error.id).toBe("E_API_005");
      }
    });
  });

  test("no match answers 200 with an empty array", async () => {
    await withTestDb(async (db) => {
      const { userId, token } = await seedTokenUser(db, { isAdmin: true });
      await seedOrg(db, userId, "Unrelated");
      const res = await getOrganizations(db, getRequest({ token, query: "?name=acme" }), SIG());
      expect(res.status).toBe(200);
      expect(await res.json()).toStrictEqual([]);
    });
  });

  test("the lookup orders in tiers and omits invisible organizations", async () => {
    await withTestDb(async (db) => {
      const { token } = await seedTokenUser(db, {});
      const userId = (await seedUser(db)).id;
      const other = await seedUser(db);
      await seedOrg(db, userId, "Mangrove Acme Co");
      await seedOrg(db, userId, "Acme Logistics");
      await seedOrg(db, userId, "Acme GmbH");
      await seedOrg(db, other.id, "Acme Hidden", { visibilityLevel: "owner" });

      const res = await getOrganizations(db, getRequest({ token, query: "?name=acme" }), SIG());
      expect(res.status).toBe(200);
      const rows = (await res.json()) as Array<{ name: string }>;
      expect(rows.map((row) => row.name)).toStrictEqual([
        "Acme GmbH",
        "Acme Logistics",
        "Mangrove Acme Co",
      ]);
    });
  });

  test("pagination applies after the ordering", async () => {
    await withTestDb(async (db) => {
      const { userId, token } = await seedTokenUser(db, { isAdmin: true });
      await seedOrg(db, userId, "Mangrove Acme Co");
      await seedOrg(db, userId, "Acme Logistics");
      await seedOrg(db, userId, "Acme GmbH");

      const res = await getOrganizations(
        db,
        getRequest({ token, query: "?name=acme&start=1&limit=1" }),
        SIG(),
      );
      expect(res.status).toBe(200);
      const rows = (await res.json()) as Array<{ name: string }>;
      expect(rows.map((row) => row.name)).toStrictEqual(["Acme Logistics"]);
    });
  });

  test("answers carry the API cache-control header", async () => {
    await withTestDb(async (db) => {
      const { userId, token } = await seedTokenUser(db, { isAdmin: true });
      await seedOrg(db, userId, "Acme GmbH");
      const res = await getOrganizations(db, getRequest({ token, query: "?name=acme" }), SIG());
      expect(res.headers.get("cache-control")).toBe(API_RESPONSE_CACHE_CONTROL);
    });
  });
});

describe("POST /api/v1/organizations", () => {
  test("creates an organization owned by the token's user", async () => {
    await withTestDb(async (db) => {
      const { userId, token } = await seedTokenUser(db, { isAdmin: true });
      const res = await postOrganizations(
        db,
        postRequest({ token, body: JSON.stringify({ name: "Acme GmbH" }) }),
        SIG(),
      );
      expect(res.status).toBe(201);
      expect(res.headers.get("cache-control")).toBe(API_RESPONSE_CACHE_CONTROL);
      const row = (await res.json()) as {
        id: string;
        name: string;
        ownerId: string;
        labels: string[];
      };
      expect(row.id).toBeTruthy();
      expect(row.name).toBe("Acme GmbH");
      expect(row.ownerId).toBe(userId);
      expect(row.labels).toStrictEqual([]);
    });
  });

  test("never rejects a duplicate name", async () => {
    await withTestDb(async (db) => {
      const { token } = await seedTokenUser(db, { isAdmin: true });
      const body = JSON.stringify({ name: "Acme GmbH" });
      const first = await postOrganizations(db, postRequest({ token, body }), SIG());
      const second = await postOrganizations(db, postRequest({ token, body }), SIG());
      expect(first.status).toBe(201);
      expect(second.status).toBe(201);
    });
  });

  test("an invalid body answers 400 E_CONTACT_010", async () => {
    await withTestDb(async (db) => {
      const { token } = await seedTokenUser(db, { isAdmin: true });
      const res = await postOrganizations(
        db,
        postRequest({ token, body: JSON.stringify({ name: "" }) }),
        SIG(),
      );
      expect(res.status).toBe(400);
      expect((await errorBody(res)).error.id).toBe("E_CONTACT_010");
    });
  });

  test("a lone latitude answers 400 E_CONTACT_002", async () => {
    await withTestDb(async (db) => {
      const { token } = await seedTokenUser(db, { isAdmin: true });
      const res = await postOrganizations(
        db,
        postRequest({
          token,
          body: JSON.stringify({ name: "Acme", address: { lat: 37.7 } }),
        }),
        SIG(),
      );
      expect(res.status).toBe(400);
      expect((await errorBody(res)).error.id).toBe("E_CONTACT_002");
    });
  });

  test("an empty required important custom field answers 400 E_CF_003", async () => {
    await withTestDb(async (db) => {
      const { token } = await seedTokenUser(db, { isAdmin: true });
      await db.insert(customFieldDefs).values({
        targetEntity: "organization",
        type: "text",
        name: "VAT",
        key: "vat",
        options: [],
        isImportant: true,
      });
      const res = await postOrganizations(
        db,
        postRequest({ token, body: JSON.stringify({ name: "Acme" }) }),
        SIG(),
      );
      expect(res.status).toBe(400);
      expect((await errorBody(res)).error.id).toBe("E_CF_003");
    });
  });

  test("unknown custom field keys are stripped like in the app", async () => {
    await withTestDb(async (db) => {
      const { token } = await seedTokenUser(db, { isAdmin: true });
      await db.insert(customFieldDefs).values({
        targetEntity: "organization",
        type: "text",
        name: "VAT",
        key: "vat",
        options: [],
      });
      const res = await postOrganizations(
        db,
        postRequest({
          token,
          body: JSON.stringify({ name: "Acme", customFields: { vat: "DE123", nope: "y" } }),
        }),
        SIG(),
      );
      expect(res.status).toBe(201);
      const row = (await res.json()) as { customFields: Record<string, unknown> };
      expect(row.customFields).toStrictEqual({ vat: "DE123" });
    });
  });

  test("a token without the create capability answers 403", async () => {
    await withTestDb(async (db) => {
      const { token } = await seedTokenUser(db, {});
      const res = await postOrganizations(
        db,
        postRequest({ token, body: JSON.stringify({ name: "Acme" }) }),
        SIG(),
      );
      expect(res.status).toBe(403);
      expect((await errorBody(res)).error.id).toMatch(/^E_PERM_/);
    });
  });

  test("a non-JSON body answers 415 and malformed JSON answers 400 E_API_006", async () => {
    await withTestDb(async (db) => {
      const { token } = await seedTokenUser(db, { isAdmin: true });
      const wrongType = await postOrganizations(
        db,
        postRequest({ token, body: "name=Acme", contentType: "text/plain" }),
        SIG(),
      );
      expect(wrongType.status).toBe(415);
      const malformed = await postOrganizations(
        db,
        postRequest({ token, body: "{not json" }),
        SIG(),
      );
      expect(malformed.status).toBe(400);
      expect((await errorBody(malformed)).error.id).toBe("E_API_006");
    });
  });
});

describe("PATCH /api/v1/organizations/{id}", () => {
  test("writes only the fields sent and returns the updated record", async () => {
    await withTestDb(async (db) => {
      const { userId, token } = await seedTokenUser(db, { isAdmin: true });
      const id = await seedOrg(db, userId, "Acme GmbH", { customFields: { vat: "DE123" } });

      await new Promise((resolve) => setTimeout(resolve, 10));
      const res = await patchOrganization(
        db,
        patchRequest({ id, token, body: JSON.stringify({ name: "Acme GmbH AG" }) }),
        SIG(),
        id,
      );
      expect(res.status).toBe(200);
      const row = (await res.json()) as {
        name: string;
        customFields: Record<string, unknown>;
        updatedAt: string;
      };
      expect(row.name).toBe("Acme GmbH AG");
      expect(row.customFields).toStrictEqual({ vat: "DE123" });
    });
  });

  test("a name change is visible to the next lookup", async () => {
    await withTestDb(async (db) => {
      const { userId, token } = await seedTokenUser(db, { isAdmin: true });
      const id = await seedOrg(db, userId, "Acme GmbH");
      const patched = await patchOrganization(
        db,
        patchRequest({ id, token, body: JSON.stringify({ name: "Zeta GmbH" }) }),
        SIG(),
        id,
      );
      expect(patched.status).toBe(200);
      const lookup = await getOrganizations(db, getRequest({ token, query: "?name=zeta" }), SIG());
      const rows = (await lookup.json()) as Array<{ id: string; name: string }>;
      expect(rows.map((row) => row.id)).toStrictEqual([id]);
    });
  });

  test("sending customFields replaces the whole map, an empty object clears it", async () => {
    await withTestDb(async (db) => {
      const { userId, token } = await seedTokenUser(db, { isAdmin: true });
      const id = await seedOrg(db, userId, "Acme", { customFields: { vat: "DE123", a: "b" } });

      const cleared = await patchOrganization(
        db,
        patchRequest({ id, token, body: JSON.stringify({ customFields: {} }) }),
        SIG(),
        id,
      );
      expect(cleared.status).toBe(200);
      const row = (await cleared.json()) as { customFields: Record<string, unknown> };
      expect(row.customFields).toStrictEqual({});
    });
  });

  test("sending labels replaces the whole set", async () => {
    await withTestDb(async (db) => {
      const { userId, token } = await seedTokenUser(db, { isAdmin: true });
      const id = await seedOrg(db, userId, "Acme");
      await db
        .update(organizations)
        .set({ labels: ["inbound"] })
        .where((await import("drizzle-orm")).eq(organizations.id, id));

      const res = await patchOrganization(
        db,
        patchRequest({ id, token, body: JSON.stringify({ labels: ["retail"] }) }),
        SIG(),
        id,
      );
      expect(res.status).toBe(200);
      const row = (await res.json()) as { labels: string[] };
      expect(row.labels).toStrictEqual(["retail"]);
    });
  });

  test("a non-uuid or unknown id answers 404 E_CONTACT_001", async () => {
    await withTestDb(async (db) => {
      const { token } = await seedTokenUser(db, { isAdmin: true });
      const notUuid = await patchOrganization(
        db,
        patchRequest({ id: "not-a-uuid", token, body: JSON.stringify({ name: "X" }) }),
        SIG(),
        "not-a-uuid",
      );
      expect(notUuid.status).toBe(404);
      expect((await errorBody(notUuid)).error.id).toBe("E_CONTACT_001");

      const unknown = await patchOrganization(
        db,
        patchRequest({
          id: "b15f0e64-8d1c-4f3a-9e2b-6a7c5d4e3f21",
          token,
          body: JSON.stringify({ name: "X" }),
        }),
        SIG(),
        "b15f0e64-8d1c-4f3a-9e2b-6a7c5d4e3f21",
      );
      expect(unknown.status).toBe(404);
      expect((await errorBody(unknown)).error.id).toBe("E_CONTACT_001");
    });
  });

  test("an invisible organization answers the same 404 as a missing one", async () => {
    await withTestDb(async (db) => {
      const { token } = await seedTokenUser(db, {});
      const other = await seedUser(db);
      const id = await seedOrg(db, other.id, "Acme Private", { visibilityLevel: "owner" });

      const res = await patchOrganization(
        db,
        patchRequest({ id, token, body: JSON.stringify({ name: "X" }) }),
        SIG(),
        id,
      );
      expect(res.status).toBe(404);
      expect((await errorBody(res)).error.id).toBe("E_CONTACT_001");
    });
  });

  test("a user without the edit capability answers 403", async () => {
    await withTestDb(async (db) => {
      const { token } = await seedTokenUser(db, {});
      const owner = await seedUser(db);
      const id = await seedOrg(db, owner.id, "Acme");

      const res = await patchOrganization(
        db,
        patchRequest({ id, token, body: JSON.stringify({ name: "X" }) }),
        SIG(),
        id,
      );
      expect(res.status).toBe(403);
      expect((await errorBody(res)).error.id).toMatch(/^E_PERM_/);
    });
  });

  test("owner transfer without the capability is silently ignored", async () => {
    await withTestDb(async (db) => {
      const { userId, token } = await seedTokenUser(db, { flags: { "contact.edit_any": true } });
      const id = await seedOrg(db, userId, "Acme");
      const other = await seedUser(db);

      const res = await patchOrganization(
        db,
        patchRequest({ id, token, body: JSON.stringify({ ownerId: other.id }) }),
        SIG(),
        id,
      );
      expect(res.status).toBe(200);
      const row = (await res.json()) as { ownerId: string };
      expect(row.ownerId).toBe(userId);
    });
  });

  test("owner transfer with the capability changes the owner", async () => {
    await withTestDb(async (db) => {
      const { userId, token } = await seedTokenUser(db, {
        flags: { "contact.edit_any": true, "deal.changeOwner_any": true },
      });
      const id = await seedOrg(db, userId, "Acme");
      const other = await seedUser(db);

      const res = await patchOrganization(
        db,
        patchRequest({ id, token, body: JSON.stringify({ ownerId: other.id }) }),
        SIG(),
        id,
      );
      expect(res.status).toBe(200);
      const row = (await res.json()) as { ownerId: string };
      expect(row.ownerId).toBe(other.id);
    });
  });

  test("an owner transfer target that does not exist answers 404 E_USER_001", async () => {
    await withTestDb(async (db) => {
      const { userId, token } = await seedTokenUser(db, {
        flags: { "contact.edit_any": true, "deal.changeOwner_any": true },
      });
      const id = await seedOrg(db, userId, "Acme");

      const res = await patchOrganization(
        db,
        patchRequest({
          id,
          token,
          body: JSON.stringify({ ownerId: "b15f0e64-8d1c-4f3a-9e2b-6a7c5d4e3f21" }),
        }),
        SIG(),
        id,
      );
      expect(res.status).toBe(404);
      expect((await errorBody(res)).error.id).toBe("E_USER_001");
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
      if (!created.ok) throw new Error("token creation failed");
      const id = await seedOrg(db, user.id, "Acme");

      const res = await patchOrganization(
        db,
        patchRequest({ id, token: created.value.token, body: JSON.stringify({ name: "X" }) }),
        SIG(),
        id,
      );
      expect(res.status).toBe(403);
      expect((await errorBody(res)).error.id).toBe("E_API_003");
    });
  });
});
