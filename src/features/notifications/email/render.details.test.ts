import { describe, expect, it } from "vitest";
import type { NotificationType } from "@/constants/notificationTypes";
import type { NotificationEmailContext } from "@/types/notificationEmail";
import { EMPTY_EMAIL_CONTEXT } from "@/types/notificationEmail";
import { renderNotificationEmail } from "./render";

function row(
  type: NotificationType,
  payload: Record<string, unknown> = {},
  entity: { entityType: string | null; entityId: string | null } = {
    entityType: "deal",
    entityId: "d1",
  },
) {
  return {
    id: "n1",
    userId: "u1",
    type,
    ...entity,
    actorId: "u2",
    payload,
    readAt: null,
    createdAt: "2026-12-07T10:00:00.000Z",
  };
}

function ctx(over: Partial<NotificationEmailContext>): NotificationEmailContext {
  return { ...EMPTY_EMAIL_CONTEXT, actorName: "Nick Hale", timeZone: "Europe/Berlin", ...over };
}

const ACTIVITY = {
  typeName: "Call",
  subject: "Intro with Acme",
  dueAt: new Date("2026-12-08T14:00:00Z"),
  allDay: false,
  location: null,
  note: "Discuss pricing tiers",
  dealTitle: "Acme partnership",
  personName: "Jane Doe",
  orgName: "Acme Inc",
};

describe("activity_assigned email", () => {
  const out = renderNotificationEmail(
    row("activity_assigned", { subject: "Intro with Acme" }),
    "Nick",
    ctx({ activity: ACTIVITY }),
  );

  it("names the assigner, the activity type and the subject in the subject line", () => {
    expect(out.subject).toBe("Nick Hale assigned you a call: Intro with Acme");
  });

  it("lists the activity, due time, linked records and note in the body", () => {
    expect(out.text).toContain("Nick Hale assigned you an activity.");
    expect(out.text).toContain("Call: Intro with Acme");
    expect(out.text).toContain("Due: Tue, Dec 8, 2026, 3:00 PM (Europe/Berlin)");
    expect(out.text).toContain("Deal: Acme partnership");
    expect(out.text).toContain("Person: Jane Doe");
    expect(out.text).toContain("Organization: Acme Inc");
    expect(out.text).toContain("Note: Discuss pricing tiers");
    expect(out.text).toContain("Open: ");
    expect(out.html).toContain("Acme partnership");
  });

  it("omits rows for linked records the loader withheld", () => {
    const thin = renderNotificationEmail(
      row("activity_assigned"),
      "Nick",
      ctx({ activity: { ...ACTIVITY, personName: null, orgName: null, note: null } }),
    );
    expect(thin.text).not.toContain("Person:");
    expect(thin.text).not.toContain("Organization:");
    expect(thin.text).not.toContain("Note:");
  });

  it("uses 'an' before an activity type that starts with a vowel", () => {
    const email = renderNotificationEmail(
      row("activity_assigned"),
      "Nick",
      ctx({ activity: { ...ACTIVITY, typeName: "Email" } }),
    );
    expect(email.subject).toBe("Nick Hale assigned you an email: Intro with Acme");
  });
});

describe("activity_reminder email", () => {
  it("keeps the reminder subject and adds the activity details", () => {
    const out = renderNotificationEmail(
      row("activity_reminder", { subject: "Intro with Acme" }),
      "Nick",
      ctx({ actorName: null, activity: ACTIVITY }),
    );
    expect(out.subject).toBe("Reminder: Intro with Acme is due soon");
    expect(out.text).toContain("Due: Tue, Dec 8, 2026, 3:00 PM (Europe/Berlin)");
    expect(out.text).toContain("Deal: Acme partnership");
  });
});

describe("deal emails", () => {
  const deal = { kind: "deal" as const, name: "Acme partnership" };

  it("names the deal, the actor and the value on a won deal", () => {
    const out = renderNotificationEmail(
      row("deal_won"),
      "Nick",
      ctx({ record: deal, dealValue: { amount: "12000.00", currency: "USD" } }),
    );
    expect(out.subject).toBe("Deal won: Acme partnership");
    expect(out.text).toContain("Nick Hale marked Acme partnership as won.");
    expect(out.text).toContain("Value: $12,000");
  });

  it("names the deal on a lost deal and omits a missing value", () => {
    const out = renderNotificationEmail(row("deal_lost"), "Nick", ctx({ record: deal }));
    expect(out.subject).toBe("Deal lost: Acme partnership");
    expect(out.text).not.toContain("Value:");
  });

  it("states the change on a followed deal update", () => {
    const out = renderNotificationEmail(
      row("deal_followed_update", { changeSummary: "Deal moved to a new stage" }),
      "Nick",
      ctx({ record: deal }),
    );
    expect(out.subject).toBe("Nick Hale updated Acme partnership");
    expect(out.text).toContain("Change: Deal moved to a new stage");
  });

  it("shows sender and subject for an email received on a deal", () => {
    const out = renderNotificationEmail(
      row("deal_email_received"),
      "Nick",
      ctx({
        actorName: null,
        record: deal,
        receivedEmail: { subject: "Re: pricing", fromEmail: "cto@acme.com" },
      }),
    );
    expect(out.subject).toBe("New email on Acme partnership: Re: pricing");
    expect(out.text).toContain("From: cto@acme.com");
    expect(out.text).toContain("Subject: Re: pricing");
    expect(out.text).toContain("Deal: Acme partnership");
  });
});

describe("collaboration emails", () => {
  const person = { kind: "person" as const, name: "Jane Doe" };

  it("quotes the note a mention came from", () => {
    const out = renderNotificationEmail(
      row("mention", { source: "note" }, { entityType: "person", entityId: "p1" }),
      "Nick",
      ctx({ record: person, excerpt: { kind: "note", text: "@Nick please call her" } }),
    );
    expect(out.subject).toBe("Nick Hale mentioned you on Jane Doe");
    expect(out.text).toContain("Person: Jane Doe");
    expect(out.text).toContain("Note: @Nick please call her");
  });

  it("quotes the reply on a comment reply", () => {
    const out = renderNotificationEmail(
      row("comment_reply", {}, { entityType: "person", entityId: "p1" }),
      "Nick",
      ctx({ record: person, excerpt: { kind: "comment", text: "Done, she agreed" } }),
    );
    expect(out.subject).toBe("Nick Hale replied to a comment on Jane Doe");
    expect(out.text).toContain("Comment: Done, she agreed");
  });
});

describe("email tracking emails", () => {
  it("names the tracked email and its recipients", () => {
    const out = renderNotificationEmail(
      row("email_open", {}, { entityType: "email_message", entityId: "m1" }),
      "Nick",
      ctx({ actorName: null, trackedEmail: { subject: "Proposal", to: ["cto@acme.com"] } }),
    );
    expect(out.subject).toBe("Your email was opened: Proposal");
    expect(out.text).toContain("To: cto@acme.com");
  });

  it("names the tracked email on a click", () => {
    const out = renderNotificationEmail(
      row("email_click", {}, { entityType: "email_message", entityId: "m1" }),
      "Nick",
      ctx({ actorName: null, trackedEmail: { subject: "Proposal", to: [] } }),
    );
    expect(out.subject).toBe("A link in your email was clicked: Proposal");
    expect(out.text).not.toContain("To:");
  });
});

describe("escaping and header safety", () => {
  it("escapes HTML in every database value", () => {
    const out = renderNotificationEmail(
      row("deal_won"),
      "Nick",
      ctx({ actorName: "<i>Eve</i>", record: { kind: "deal", name: "<b>R&D</b>" } }),
    );
    expect(out.html).not.toContain("<b>R&D</b>");
    expect(out.html).not.toContain("<i>Eve</i>");
    expect(out.html).toContain("&lt;b&gt;R&amp;D&lt;/b&gt;");
  });

  it("keeps the subject on one line and caps its length", () => {
    const out = renderNotificationEmail(
      row("activity_assigned"),
      "Nick",
      ctx({ activity: { ...ACTIVITY, subject: `Line one\r\nBcc: x@y.z ${"a".repeat(300)}` } }),
    );
    expect(out.subject).not.toMatch(/[\r\n]/);
    expect(out.subject.length).toBeLessThanOrEqual(150);
  });
});
