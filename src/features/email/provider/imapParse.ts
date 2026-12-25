import PostalMime, { type Address } from "postal-mime";
import { joinHeaders, type ParsedMessage } from "../mimeParse";
import { bodySnippet } from "../snippetText";

export interface ImapThreadHeaders {
  messageId?: string | undefined;
  inReplyTo?: string | undefined;
  references?: string | undefined;
}

export function bareMessageId(raw: string | undefined): string {
  if (raw === undefined) return "";
  const trimmed = raw.trim();
  const bare = trimmed.startsWith("<") && trimmed.endsWith(">") ? trimmed.slice(1, -1) : trimmed;
  return bare.trim();
}

function referencesRoot(raw: string | undefined): string {
  if (raw === undefined) return "";
  for (const part of raw.split(" ")) {
    const bare = bareMessageId(part);
    if (bare !== "") return bare;
  }
  return "";
}

export function imapThreadId(headers: ImapThreadHeaders): string {
  const root = referencesRoot(headers.references);
  if (root !== "") return root;
  const inReplyTo = bareMessageId(headers.inReplyTo);
  if (inReplyTo !== "") return inReplyTo;
  return bareMessageId(headers.messageId);
}

function addressList(list: Address[] | undefined): string[] {
  return (list ?? [])
    .flatMap((a) => (a.group !== undefined ? a.group : [a]))
    .map((a) => a.address.trim())
    .filter((address) => address.length > 0);
}

function attachmentSize(content: ArrayBuffer | Uint8Array | string): number {
  if (typeof content === "string") return content.length;
  return content.byteLength;
}

export interface ImapSourceRef {
  folder: string;
  uidValidity: string;
  uid: number;
  source: Buffer;
  direction?: "inbound" | "outbound";
}

export async function parseImapSource(ref: ImapSourceRef): Promise<ParsedMessage> {
  const email = await PostalMime.parse(ref.source);
  const fallbackId = `${ref.folder}/${ref.uidValidity}/${ref.uid}`;
  const providerMessageId = bareMessageId(email.messageId) || fallbackId;
  const threadId =
    imapThreadId({
      messageId: email.messageId,
      inReplyTo: email.inReplyTo,
      references: email.references,
    }) || providerMessageId;
  const from = email.from !== undefined && email.from.group === undefined ? email.from : undefined;
  const fromEmail = from?.address.trim() ?? "";
  const sentAt = email.date === undefined ? null : new Date(email.date);
  return {
    providerMessageId,
    threadId,
    fromEmail,
    fromName: from === undefined || from.name === "" ? null : from.name,
    toEmails: addressList(email.to),
    ccEmails: addressList(email.cc),
    subject: email.subject ?? null,
    snippet: bodySnippet(email.html ?? email.text ?? null),
    bodyHtml: email.html ?? null,
    bodyText: email.text ?? null,
    sentAt: sentAt !== null && Number.isNaN(sentAt.getTime()) ? null : sentAt,
    participants: [fromEmail, ...addressList(email.to), ...addressList(email.cc)].filter(
      (a) => a.length > 0,
    ),
    attachments: email.attachments.map((a, i) => ({
      filename: a.filename ?? "",
      mimeType: a.mimeType,
      sizeBytes: attachmentSize(a.content),
      providerAttachmentId: String(i + 1),
    })),
    providerFolder: ref.folder,
    providerUid: ref.uid,
    providerReferences: email.references ?? null,
    providerInReplyTo: email.inReplyTo ?? null,
    messageIdHeader: email.messageId ?? null,
    ancestorIdHeaders: joinHeaders(email.inReplyTo, email.references),
    ...(ref.direction === undefined ? {} : { direction: ref.direction }),
  };
}

export async function tryParseImapSource(
  ref: ImapSourceRef,
  signal: AbortSignal,
  parse: (ref: ImapSourceRef) => Promise<ParsedMessage> = parseImapSource,
): Promise<ParsedMessage | null> {
  try {
    return await parse(ref);
  } catch (e) {
    if (signal.aborted) throw e;
    console.warn("[imap] skipping unparseable message", {
      folder: ref.folder,
      uid: ref.uid,
      name: e instanceof Error ? e.name : "unknown",
    });
    return null;
  }
}

export interface ImapReplyHeaders {
  inReplyTo: string;
  references?: string;
}

export function imapReplyHeaders(args: {
  parentMessageId: string;
  parentReferences: string | null;
}): ImapReplyHeaders {
  const parent = `<${bareMessageId(args.parentMessageId)}>`;
  const chain =
    args.parentReferences === null
      ? []
      : args.parentReferences.split(/\s+/).filter((part) => part !== "");
  if (chain.length === 0) return { inReplyTo: parent, references: parent };
  const tail = chain[chain.length - 1];
  const references = tail === parent ? chain : [...chain, parent];
  return { inReplyTo: parent, references: references.join(" ") };
}
