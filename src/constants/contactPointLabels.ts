export const PHONE_LABELS = ["Work", "Mobile", "Home", "Other"] as const;
export const EMAIL_LABELS = ["Work", "Home", "Other"] as const;

export type PhoneLabel = (typeof PHONE_LABELS)[number];
export type EmailLabel = (typeof EMAIL_LABELS)[number];
