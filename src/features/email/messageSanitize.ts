import type { ParsedMessage } from "./mimeParse";

export function stripNul(value: string): string {
  return value.replaceAll("\u0000", "");
}

function stripNulOrNull(value: string | null): string | null {
  return value === null ? null : stripNul(value);
}

export function sanitizeParsedMessage(message: ParsedMessage): ParsedMessage {
  return {
    ...message,
    providerMessageId: stripNul(message.providerMessageId),
    threadId: stripNul(message.threadId),
    fromEmail: stripNul(message.fromEmail),
    fromName: stripNulOrNull(message.fromName),
    toEmails: message.toEmails.map(stripNul),
    ccEmails: message.ccEmails.map(stripNul),
    subject: stripNulOrNull(message.subject),
    snippet: stripNulOrNull(message.snippet),
    bodyHtml: stripNulOrNull(message.bodyHtml),
    bodyText: stripNulOrNull(message.bodyText),
    participants: message.participants.map(stripNul),
    attachments: message.attachments.map((attachment) => ({
      ...attachment,
      filename: stripNul(attachment.filename),
      mimeType: stripNul(attachment.mimeType),
      providerAttachmentId: stripNul(attachment.providerAttachmentId),
    })),
    providerFolder: stripNulOrNull(message.providerFolder ?? null),
    providerReferences: stripNulOrNull(message.providerReferences ?? null),
    providerInReplyTo: stripNulOrNull(message.providerInReplyTo ?? null),
  };
}
