import type { z } from "zod";
import { SCHEDULING_LIMITS as LIMITS } from "@/constants/scheduling";
import {
  type InviteeProblem,
  inviteeAnswer,
  inviteeCode,
  inviteeEmail,
  inviteeName,
  problemOf,
} from "../../inviteeRules";
import type { PublicLinkView } from "../../publicView";
import { PUBLIC_STRINGS } from "./strings";

const T = PUBLIC_STRINGS.form;

export type InviteeFields = PublicLinkView["inviteeFields"];

export interface InviteeDraft {
  name: string;
  email: string;
  answers: Record<string, string>;
  code: string;
}

export const EMPTY_DRAFT: InviteeDraft = { name: "", email: "", answers: {}, code: "" };

const NAME_MESSAGES: Record<InviteeProblem, string> = {
  missing: T.nameMissing,
  too_long: T.tooLong(LIMITS.inviteeNameMaxChars),
  web_address: T.nameWebAddress,
  hidden_character: T.hiddenCharacter,
  malformed: T.nameMissing,
};

const EMAIL_MESSAGES: Record<InviteeProblem, string> = {
  missing: T.emailMissing,
  too_long: T.tooLong(LIMITS.inviteeEmailMaxChars),
  web_address: T.emailInvalid,
  hidden_character: T.emailInvalid,
  malformed: T.emailInvalid,
};

const ANSWER_MESSAGES: Record<InviteeProblem, string> = {
  missing: T.answerMissing,
  too_long: T.tooLong(LIMITS.answerMaxChars),
  web_address: T.answerMissing,
  hidden_character: T.hiddenCharacter,
  malformed: T.answerMissing,
};

const CODE_MESSAGES: Record<InviteeProblem, string> = {
  missing: T.codeInvalid,
  too_long: T.codeInvalid,
  web_address: T.codeInvalid,
  hidden_character: T.codeInvalid,
  malformed: T.codeInvalid,
};

export interface FormRow {
  key: string;
  label: string;
  required: boolean;
  type: "text" | "email";
  inputMode?: "numeric";
  autoComplete: string;
  value: string;
  rule: z.ZodType<string>;
  messages: Record<InviteeProblem, string>;
  withValue: (draft: InviteeDraft, value: string) => InviteeDraft;
}

export function formRows(fields: InviteeFields, draft: InviteeDraft): FormRow[] {
  return [
    {
      key: "name",
      label: T.name,
      required: true,
      type: "text",
      autoComplete: "name",
      value: draft.name,
      rule: inviteeName,
      messages: NAME_MESSAGES,
      withValue: (before, name) => ({ ...before, name }),
    },
    {
      key: "email",
      label: T.email,
      required: true,
      type: "email",
      autoComplete: "email",
      value: draft.email,
      rule: inviteeEmail,
      messages: EMAIL_MESSAGES,
      withValue: (before, email) => ({ ...before, email, code: "" }),
    },
    ...fields.map(
      ({ id, label, required }): FormRow => ({
        key: `answer-${id}`,
        label,
        required,
        type: "text",
        autoComplete: "off",
        value: draft.answers[id] ?? "",
        rule: inviteeAnswer,
        messages: ANSWER_MESSAGES,
        withValue: (before, value) => ({ ...before, answers: { ...before.answers, [id]: value } }),
      }),
    ),
  ];
}

export function codeRow(draft: InviteeDraft): FormRow {
  return {
    key: "code",
    label: T.code,
    required: true,
    type: "text",
    inputMode: "numeric",
    autoComplete: "one-time-code",
    value: draft.code,
    rule: inviteeCode,
    messages: CODE_MESSAGES,
    withValue: (before, code) => ({ ...before, code }),
  };
}

export function problemWith({ value, required, rule, messages }: FormRow): string | null {
  if (required && value.trim() === "") return messages.missing;
  const problem = problemOf(rule, value);
  return problem === null ? null : messages[problem];
}

export function answersOf(
  fields: InviteeFields,
  draft: InviteeDraft,
): { fieldId: string; value: string }[] {
  return fields.map(({ id }) => ({ fieldId: id, value: (draft.answers[id] ?? "").trim() }));
}
