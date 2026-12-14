export const DENIAL_REASONS = [
  "admin_only",
  "pipeline_group",
  "visibility_group_choice",
  "mailbox_access",
  "mailbox_manager",
  "file_uploader",
  "linked_record",
] as const;

export type DenialReason = (typeof DENIAL_REASONS)[number];
