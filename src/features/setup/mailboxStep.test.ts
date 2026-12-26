import { afterEach, expect, it, vi } from "vitest";
import type * as EnvModule from "@/config/env";
import { env } from "@/config/env";
import { emailAccounts } from "@/db/schema";
import { withTestDb } from "@/db/testing";
import { seedUser } from "@/db/testing/factories";
import { readMailboxStep } from "./mailboxStep";
import { signal } from "./setup.testHelpers";

vi.mock("@/config/env", async (original) => {
  const actual = await original<typeof EnvModule>();
  return { ...actual, env: { ...actual.env } };
});

const providers = (google: boolean, imap: boolean) => {
  env.googleConfigured = google;
  env.IMAP_ENABLED = imap;
};

afterEach(() => providers(true, false));

it("looks at the signed-in admin's own mailbox only", async () => {
  await withTestDb(async (db) => {
    const ann = await seedUser(db, { isAdmin: true });
    const ben = await seedUser(db, { isAdmin: true });
    await db.insert(emailAccounts).values({ userId: ann.id, emailAddress: "ann@example.com" });
    expect(await readMailboxStep(db, ann.id, signal)).toBe("connected");
    expect(await readMailboxStep(db, ben.id, signal)).toBe("open");
  });
});

it.each([
  "disconnected",
  "error",
] as const)("does not count a mailbox in state %s", async (status) => {
  await withTestDb(async (db) => {
    const ann = await seedUser(db, { isAdmin: true });
    await db
      .insert(emailAccounts)
      .values({ userId: ann.id, emailAddress: "ann@example.com", status });
    expect(await readMailboxStep(db, ann.id, signal)).toBe("open");
  });
});

it("is offered with Google or IMAP and left out with neither", async () => {
  await withTestDb(async (db) => {
    const ann = await seedUser(db, { isAdmin: true });
    providers(false, true);
    expect(await readMailboxStep(db, ann.id, signal)).toBe("open");
    providers(false, false);
    expect(await readMailboxStep(db, ann.id, signal)).toBe("unavailable");
  });
});
