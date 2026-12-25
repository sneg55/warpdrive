import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { activities, deals } from "@/db/schema";
import { runEmailNotificationJob } from "@/features/notifications/email/job";
import { meetingText } from "@/features/notifications/meeting";
import { makeTestDb, type TestDb } from "@/test/db";
import { ok } from "@/types/result";
import { notificationsOf, syncMeeting } from "./google/syncFixtures.test-helpers";
import { signal, typeId } from "./linkFixtures.test-helpers";
import { seedDeal } from "./manageFixtures.test-helpers";
import { notifyHost } from "./notifyHost";

let h: TestDb;
let meeting: string;

beforeAll(async () => {
  h = await makeTestDb();
  meeting = await typeId(h.db);
});
afterAll(async () => {
  await h.close();
});

const TITLE = "Secret acquisition";

async function onHiddenDeal(deleted: boolean) {
  const m = await syncMeeting(h.db, meeting);
  const dealId = await seedDeal(h.db);
  await h.db
    .update(deals)
    .set({ title: TITLE, visibilityLevel: "owner" })
    .where(eq(deals.id, dealId));
  const [activity] = await h.db
    .update(activities)
    .set({ dealId, deletedAt: deleted ? new Date() : null })
    .where(eq(activities.id, m.activity.id))
    .returning();
  return { ...m, dealId, activity: activity ?? m.activity };
}

async function emailOf(notificationId: string): Promise<string> {
  let sent = "";
  await runEmailNotificationJob(h.db, { notificationId }, signal, {
    send: (_account, message) => {
      sent = `${message.subject}\n${message.bodyText}\n${message.bodyHtml}`;
      return Promise.resolve(ok({ providerMessageId: "m" }));
    },
  });
  return sent;
}

describe("notifyHost for a host who lost access to the deal", () => {
  it.each([
    ["booked", false, "Jane Doe booked Intro call", "/activities/calendar?activity="],
    ["cancelled", true, "Jane Doe cancelled Intro call", "/activities/scheduler"],
    ["invite_failed", false, "was not sent", "/activities/calendar?activity="],
  ] as const)("still tells them about %s, without the deal", async (event, gone, text, link) => {
    const m = await onHiddenDeal(gone);

    await notifyHost(h.db, { event, booking: m.booking, activity: m.activity, signal });

    const [sent] = await notificationsOf(h.db, m.host.id);
    expect(sent).toMatchObject({ entityType: null, entityId: null });
    expect(meetingText(sent?.payload)).toContain(text);
    const email = await emailOf(sent?.id ?? "");
    expect(email).toContain(text);
    expect(email).toContain(link);
    for (const hidden of [TITLE, m.dealId]) {
      expect(JSON.stringify(sent)).not.toContain(hidden);
      expect(email).not.toContain(hidden);
    }
  });
});
