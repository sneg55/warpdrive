import { z } from "zod";
import { IMAP_MAX_PASSWORD_LENGTH } from "@/constants/email";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import { err, ok, type Result } from "@/types/result";
import { decryptToken, encryptToken } from "../crypto";

const credentialsSchema = z.object({
  username: z.string().min(1).max(254),
  password: z.string().min(1).max(IMAP_MAX_PASSWORD_LENGTH),
  allowSelfSigned: z.boolean(),
  port: z.number().int().min(1).max(65535),
  secure: z.boolean(),
  smtpSecure: z.boolean().optional(),
});

export type ImapCredentials = z.infer<typeof credentialsSchema>;

export function encryptImapCredentials(credentials: ImapCredentials): Buffer {
  return encryptToken(JSON.stringify(credentials));
}

function parseJson(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    return undefined;
  }
}

export function decryptImapCredentials(packed: Buffer): Result<ImapCredentials, AppError> {
  const plain = decryptToken(packed);
  if (!plain.ok) {
    return err(new AppError(ERROR_IDS.IMAP_CREDENTIALS_INVALID, "imap credentials unreadable", {}));
  }
  const parsed = credentialsSchema.safeParse(parseJson(plain.value));
  if (!parsed.success) {
    return err(new AppError(ERROR_IDS.IMAP_CREDENTIALS_INVALID, "imap credentials unreadable", {}));
  }
  return ok(parsed.data);
}
