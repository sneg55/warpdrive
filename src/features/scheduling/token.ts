import { randomBytes, randomInt } from "node:crypto";
import { SHARE_CODE_ALPHABET, SHARE_CODE_CHARS, SHARE_TOKEN_BYTES } from "@/constants/scheduling";

export function newToken(): string {
  return randomBytes(SHARE_TOKEN_BYTES).toString("base64url");
}

export function newShareCode(): string {
  return Array.from({ length: SHARE_CODE_CHARS }, () =>
    SHARE_CODE_ALPHABET.charAt(randomInt(SHARE_CODE_ALPHABET.length)),
  ).join("");
}
