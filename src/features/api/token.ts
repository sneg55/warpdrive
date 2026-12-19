import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

export const API_TOKEN_PREFIX = "wd_";
const TOKEN_ID_LENGTH = 12;
const SECRET_BYTES = 32;
const SECRET_LENGTH = 43;
const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const TOKEN_ID_PATTERN = new RegExp(`^[A-Z2-7]{${TOKEN_ID_LENGTH}}$`);
const SECRET_PATTERN = new RegExp(`^[A-Za-z0-9_-]{${SECRET_LENGTH}}$`);

export interface GeneratedApiToken {
  tokenId: string;
  secret: string;
  token: string;
  secretHash: string;
}

export interface ParsedApiToken {
  tokenId: string;
  secret: string;
}

function base32Id(): string {
  const bytes = randomBytes(TOKEN_ID_LENGTH);
  let id = "";
  for (const byte of bytes) id += BASE32_ALPHABET[byte % BASE32_ALPHABET.length];
  return id;
}

export function hashApiTokenSecret(secret: string): string {
  return createHash("sha256").update(secret).digest("base64url");
}

export function verifyApiTokenSecret(secret: string, storedHash: string): boolean {
  const candidate = Buffer.from(hashApiTokenSecret(secret));
  const stored = Buffer.from(storedHash);
  if (candidate.length !== stored.length) return false;
  return timingSafeEqual(candidate, stored);
}

export function generateApiToken(): GeneratedApiToken {
  const tokenId = base32Id();
  const secret = randomBytes(SECRET_BYTES).toString("base64url");
  return {
    tokenId,
    secret,
    token: `${API_TOKEN_PREFIX}${tokenId}_${secret}`,
    secretHash: hashApiTokenSecret(secret),
  };
}

export function parseApiToken(raw: string): ParsedApiToken | null {
  if (!raw.startsWith(API_TOKEN_PREFIX)) return null;
  const body = raw.slice(API_TOKEN_PREFIX.length);
  const tokenId = body.slice(0, TOKEN_ID_LENGTH);
  if (TOKEN_ID_PATTERN.test(tokenId) !== true) return null;
  if (body.charAt(TOKEN_ID_LENGTH) !== "_") return null;
  const secret = body.slice(TOKEN_ID_LENGTH + 1);
  if (SECRET_PATTERN.test(secret) !== true) return null;
  return { tokenId, secret };
}
