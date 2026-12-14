import {
  ASK_ADMIN_TO_CHANGE_SET,
  DENIED_GENERIC_BODY,
  DENIED_TITLE,
  FLAG_PHRASES,
  REASON_TEXT,
} from "@/constants/permissionDenialStrings";
import type { Denial } from "@/types/denial";

export interface DeniedContent {
  title: string;
  body: string;
}

function bodyFor(denial: Denial | undefined): string {
  if (denial === undefined) return `${DENIED_GENERIC_BODY} ${ASK_ADMIN_TO_CHANGE_SET}`;
  if (denial.kind === "reason") return REASON_TEXT[denial.reason];
  return `Your permission set doesn't allow ${FLAG_PHRASES[denial.flag]} (${denial.flag}). ${ASK_ADMIN_TO_CHANGE_SET}`;
}

export function deniedContent(denial: Denial | undefined): DeniedContent {
  return { title: DENIED_TITLE, body: bodyFor(denial) };
}
