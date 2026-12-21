export type EmailRecordKind = "deal" | "person" | "organization" | "lead";

export interface EmailActivityFacts {
  typeName: string | null;
  subject: string;
  dueAt: Date | null;
  allDay: boolean;
  location: string | null;
  note: string | null;
  dealTitle: string | null;
  personName: string | null;
  orgName: string | null;
}

export interface NotificationEmailContext {
  actorName: string | null;
  timeZone: string | null;
  record: { kind: EmailRecordKind; name: string } | null;
  dealValue: { amount: string; currency: string } | null;
  activity: EmailActivityFacts | null;
  excerpt: { kind: "note" | "comment"; text: string } | null;
  trackedEmail: { subject: string | null; to: string[] } | null;
  receivedEmail: { subject: string | null; fromEmail: string } | null;
}

export const EMPTY_EMAIL_CONTEXT: NotificationEmailContext = {
  actorName: null,
  timeZone: null,
  record: null,
  dealValue: null,
  activity: null,
  excerpt: null,
  trackedEmail: null,
  receivedEmail: null,
};
