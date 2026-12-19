import { createHash } from "node:crypto";
import { describe, expect, test } from "vitest";
import { generateApiToken, hashApiTokenSecret, parseApiToken, verifyApiTokenSecret } from "./token";

describe("API token wire format", () => {
  test("roundtrips a generated token through the parser", () => {
    const generated = generateApiToken();
    expect(generated.token).toBe(`wd_${generated.tokenId}_${generated.secret}`);
    const parsed = parseApiToken(generated.token);
    expect(parsed).toEqual({ tokenId: generated.tokenId, secret: generated.secret });
  });

  test("the token id is 12 base32 characters and the secret is 43 base64url characters", () => {
    const generated = generateApiToken();
    expect(generated.tokenId).toMatch(/^[A-Z2-7]{12}$/);
    expect(generated.secret).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });

  test("generating twice yields different ids and secrets", () => {
    const a = generateApiToken();
    const b = generateApiToken();
    expect(a.tokenId).not.toBe(b.tokenId);
    expect(a.secret).not.toBe(b.secret);
  });

  test("the stored hash is sha256 of the secret in base64url and never the secret itself", () => {
    const generated = generateApiToken();
    const expected = createHash("sha256").update(generated.secret).digest("base64url");
    expect(generated.secretHash).toBe(expected);
    expect(generated.secretHash).not.toContain(generated.secret);
    expect(hashApiTokenSecret(generated.secret)).toBe(expected);
  });

  test("secret verification is true for the matching secret and false otherwise", () => {
    const a = generateApiToken();
    const b = generateApiToken();
    expect(verifyApiTokenSecret(a.secret, a.secretHash)).toBe(true);
    expect(verifyApiTokenSecret(b.secret, a.secretHash)).toBe(false);
    expect(verifyApiTokenSecret(a.secret, b.secretHash)).toBe(false);
  });

  test("parsing rejects malformed wire strings", () => {
    expect(parseApiToken("")).toBeNull();
    expect(parseApiToken("wd_")).toBeNull();
    expect(parseApiToken(`pk_ABCDEFGH2345_${"a".repeat(43)}`)).toBeNull();
    expect(parseApiToken(`wd_abcdefgh2345_${"a".repeat(43)}`)).toBeNull();
    expect(parseApiToken(`wd_ABCDEFGH234_${"a".repeat(43)}`)).toBeNull();
    expect(parseApiToken("wd_ABCDEFGH2345_short")).toBeNull();
    expect(parseApiToken(`wd_ABCDEFGH2345_${"a".repeat(43)}_extra`)).toBeNull();
  });
});
