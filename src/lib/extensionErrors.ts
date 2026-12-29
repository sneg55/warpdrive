import { extensionErrorDetails } from "@/extensions/shared/errorDetails";
import type { ExtensionErrorDetail } from "@/types/extensionErrors";

const DETAILS: ReadonlyMap<string, ExtensionErrorDetail> = new Map(
  Object.entries<ExtensionErrorDetail>(extensionErrorDetails),
);

export function extensionErrorDetail(id: string): ExtensionErrorDetail | undefined {
  return DETAILS.get(id);
}

export function extensionErrorText(id: string): { title: string; body: string } | undefined {
  const detail = DETAILS.get(id);
  return detail === undefined ? undefined : { title: detail.title, body: detail.body };
}
