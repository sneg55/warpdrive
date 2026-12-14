import { deniedContent } from "@/features/permissions/deniedMessage";
import type { Denial } from "@/types/denial";

export interface RowErrorLike {
  field: string;
  message: string;
  denial?: Denial;
}

export function rowErrorText(error: RowErrorLike): string {
  return error.denial === undefined
    ? `${error.field}: ${error.message}`
    : deniedContent(error.denial).body;
}

export function rowErrorsText(errors: readonly RowErrorLike[]): string {
  return errors.map(rowErrorText).join("; ");
}
