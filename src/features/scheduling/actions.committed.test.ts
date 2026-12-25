import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import type { Db } from "@/db/client";
import { schedulingLinks } from "@/db/schema";
import { makeTestDb } from "@/test/db";

const harness = vi.hoisted(() => ({ db: null as unknown, actor: null as unknown }));

vi.mock("@/server/trpc/context", () => ({
  createContext: () => Promise.resolve({ actor: harness.actor, db: harness.db }),
}));
vi.mock("@/features/identity/actions/shared", () => ({
  guardCsrf: () => Promise.resolve({ ok: true }),
}));

import { createLinkAction, updateLinkAction } from "./actions";
import { generalInput, seedOwner, signal, typeId } from "./linkFixtures.test-helpers";
import { createLink } from "./linksRepo";

let h: Awaited<ReturnType<typeof makeTestDb>>;

beforeAll(async () => {
  h = await makeTestDb();
}, 60_000);
afterAll(async () => {
  await h.close();
});
beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

function lostAfterTheFirstWrite(db: Db): Db {
  let written = false;
  return new Proxy(db, {
    get(target, name) {
      if (written) throw new TypeError("connection lost");
      if (name === "update") written = true;
      if (name === "transaction") {
        return async (...args: Parameters<Db["transaction"]>) => {
          const result = await target.transaction(...args);
          written = true;
          return result;
        };
      }
      const value: unknown = Reflect.get(target, name);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
}

const namesOf = async (ownerId: string) =>
  (await h.db.select().from(schedulingLinks).where(eq(schedulingLinks.ownerId, ownerId))).map(
    (link) => link.meetingName,
  );

it("reports a new link as saved when the database is lost right after the commit", async () => {
  const owner = await seedOwner(h.db);
  harness.actor = owner;
  harness.db = lostAfterTheFirstWrite(h.db);

  const result = await createLinkAction(generalInput(await typeId(h.db)), "t");

  expect(await namesOf(owner.id)).toEqual(["Intro call"]);
  expect(result).toMatchObject({
    ok: true,
    value: { name: "Intro call", url: expect.stringContaining("/book/") },
  });
});

it("reports an edit as saved when the database is lost right after the commit", async () => {
  const owner = await seedOwner(h.db);
  const input = generalInput(await typeId(h.db));
  const link = await createLink(h.db, owner, input, signal);
  if (!link.ok) throw new Error(link.error.id);
  harness.actor = owner;
  harness.db = lostAfterTheFirstWrite(h.db);

  const result = await updateLinkAction(
    { id: link.value.id, input: { ...input, meetingName: "Demo" } },
    "t",
  );

  expect(await namesOf(owner.id)).toEqual(["Demo"]);
  expect(result).toMatchObject({
    ok: true,
    value: { id: link.value.id, name: "Demo", url: expect.stringContaining("/book/") },
  });
});
