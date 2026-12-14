import type { GmailPart } from "./gmailSchemas";

export interface ParsedAttachment {
  filename: string;
  mimeType: string;
  sizeBytes: number;
  providerAttachmentId: string;
}

export function extractAttachments(payload: GmailPart | undefined): ParsedAttachment[] {
  if (payload === undefined) return [];
  const out: ParsedAttachment[] = [];
  const walk = (part: GmailPart): void => {
    const filename = part.filename ?? "";
    const attachmentId = part.body?.attachmentId;
    if (filename !== "" && attachmentId !== undefined && attachmentId !== "") {
      out.push({
        filename,
        mimeType: part.mimeType ?? "application/octet-stream",
        sizeBytes: part.body?.size ?? 0,
        providerAttachmentId:
          part.partId === undefined || part.partId === "" ? attachmentId : part.partId,
      });
    }
    for (const child of part.parts ?? []) walk(child);
  };
  walk(payload);
  return out;
}

export function attachmentHandle(payload: GmailPart | undefined, partId: string): string | null {
  if (payload === undefined) return null;
  let found: string | null = null;
  const walk = (part: GmailPart): void => {
    if (found !== null) return;
    const attachmentId = part.body?.attachmentId;
    if (part.partId === partId && attachmentId !== undefined && attachmentId !== "") {
      found = attachmentId;
      return;
    }
    for (const child of part.parts ?? []) walk(child);
  };
  walk(payload);
  return found;
}
