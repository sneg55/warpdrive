import { ENRICHMENT_STRINGS } from "@/constants/enrichmentStrings";

const S = ENRICHMENT_STRINGS.prospects;

export function reviewError(
  applyError: string | null,
  mappingsMismatch: boolean,
  queueStatus: string,
  queueError: string | null,
): string | null {
  if (applyError !== null) return applyError;
  if (mappingsMismatch) return S.mappingsChangedError;
  if (queueStatus !== "error") return null;
  if (queueError === null || queueError === S.revealFailed) return S.revealFailed;
  return `${S.revealFailed} ${queueError}`;
}
