import { eq } from "drizzle-orm";
import { describe, expect, it, vi } from "vitest";
import { notifications } from "@/db/schema";
import { withTestDb } from "@/db/testing";
import { seedUser } from "@/db/testing/factories";
import type { AuthUser } from "@/features/permissions/types";
import type { ExtensionNotificationKind } from "./extension";

vi.mock("@/extensions/shared/notificationKinds", () => ({
  extensionNotificationKinds: ["parcel_delivered"],
}));

import { getFeed } from "./feed";
import { notifyExtension } from "./notifyExtension";
import { setPreference } from "./preferences";
import { createNotification } from "./produce";

const declared = (kind: string) => kind as ExtensionNotificationKind;
const TITLE = "Parcel 42 was delivered";
const sig = (): AbortSignal => new AbortController().signal;

function args(recipientId: string, href = "/parcels/42") {
  return {
    recipientId,
    kind: declared("parcel_delivered"),
    title: TITLE,
    href,
    entityType: null,
    entityId: null,
    actorId: null,
    signal: sig(),
  };
}

describe("notifyExtension", () => {
  it("puts the notification in the recipient's feed", async () => {
    await withTestDb(async (db) => {
      const user = await seedUser(db);
      await notifyExtension(db, args(user.id));
      const rows = await db.select().from(notifications).where(eq(notifications.userId, user.id));
      expect(rows).toMatchObject([
        {
          type: "extension",
          payload: { kind: "parcel_delivered", title: TITLE, href: "/parcels/42" },
        },
      ]);
    });
  });

  it("stores nothing when the link leaves the app", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    await withTestDb(async (db) => {
      const user = await seedUser(db);
      await notifyExtension(db, args(user.id, "https://evil.example"));
      expect(await db.select().from(notifications)).toEqual([]);
      expect(warn).toHaveBeenCalledWith(
        "notification produce failed",
        expect.objectContaining({ error: "E_NOTIF_004" }),
      );
    });
    warn.mockRestore();
  });

  it("honours the one preference every extension notification shares", async () => {
    await withTestDb(async (db) => {
      const user = await seedUser(db);
      const reader: AuthUser = {
        id: user.id,
        type: "regular",
        isActive: true,
        groupIds: new Set<string>(),
      };
      await notifyExtension(db, args(user.id));
      await setPreference(db, user.id, "extension", { inApp: false, email: false }, sig());
      expect(await getFeed(db, reader, 10, sig())).toEqual([]);
      await setPreference(db, user.id, "extension", { inApp: true, email: false }, sig());
      expect(await getFeed(db, reader, 10, sig())).toHaveLength(1);
    });
  });
});

describe("createNotification", () => {
  it("stores only the checked extension payload, with its canonical link", async () => {
    await withTestDb(async (db) => {
      const user = await seedUser(db);
      const input = { recipientId: user.id, entityType: null, entityId: null, actorId: null };
      const payload = {
        kind: "parcel_delivered",
        title: TITLE,
        href: "/contacts?name=Renée",
        internalNote: "do not show",
      };
      await createNotification(db, { ...input, type: "extension", payload }, sig());
      const [stored] = await db.select().from(notifications);
      expect(stored?.payload).toEqual({
        kind: "parcel_delivered",
        title: TITLE,
        href: "/contacts?name=Ren%C3%A9e",
      });
    });
  });

  it("refuses an extension payload it cannot show, whoever calls it", async () => {
    await withTestDb(async (db) => {
      const user = await seedUser(db);
      const input = { recipientId: user.id, entityType: null, entityId: null, actorId: null };
      const result = await createNotification(
        db,
        { ...input, type: "extension", payload: { title: TITLE } },
        sig(),
      );
      expect(result.ok ? null : result.error.id).toBe("E_NOTIF_004");
    });
  });
});
