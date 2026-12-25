import { z } from "zod";
import { EMAIL_CODE_DIGITS, SCHEDULING_LIMITS as LIMITS } from "@/constants/scheduling";

const PROBLEMS = ["missing", "too_long", "web_address", "hidden_character", "malformed"] as const;

export type InviteeProblem = (typeof PROBLEMS)[number];

const CONTROL_CHARACTER = /\p{Cc}/u;
const SCHEME_OR_WWW = /:\/\/|www\./i;
const DOMAIN = /[\p{L}\p{N}]\.(?:\p{L}{2,}|xn--)/iu;
const HOST_WITH_PATH = /[\p{L}\p{N}]\.[\p{L}\p{N}-]+[/]/u;
const WEB_ADDRESSES = [SCHEME_OR_WWW, DOMAIN, HOST_WITH_PATH];
const NULL_CHARACTER = "\u0000";
const LONE_SURROGATE = /\p{Surrogate}/u;

const because = (problem: InviteeProblem) => ({ error: problem });

export const wellFormedText = z
  .string()
  .refine((text) => !LONE_SURROGATE.test(text), because("hidden_character"));

export const inviteeName = wellFormedText
  .trim()
  .min(1, because("missing"))
  .max(LIMITS.inviteeNameMaxChars, because("too_long"))
  .refine((name) => !CONTROL_CHARACTER.test(name), because("hidden_character"))
  .refine((name) => !WEB_ADDRESSES.some((address) => address.test(name)), because("web_address"));

export const inviteeEmail = wellFormedText
  .trim()
  .toLowerCase()
  .min(1, because("missing"))
  .max(LIMITS.inviteeEmailMaxChars, because("too_long"))
  .pipe(z.email(because("malformed")));

export const inviteeAnswer = wellFormedText
  .trim()
  .max(LIMITS.answerMaxChars, because("too_long"))
  .refine((value) => !value.includes(NULL_CHARACTER), because("hidden_character"));

export const inviteeCode = z
  .string()
  .trim()
  .regex(new RegExp(`^\\d{${EMAIL_CODE_DIGITS}}$`), because("malformed"));

export function problemOf(rule: z.ZodType<string>, value: string): InviteeProblem | null {
  const parsed = rule.safeParse(value);
  if (parsed.success) return null;
  const message = parsed.error.issues[0]?.message;
  return PROBLEMS.find((problem) => problem === message) ?? "malformed";
}
