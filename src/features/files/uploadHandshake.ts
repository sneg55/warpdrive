import { ERROR_IDS } from "@/constants/errorIds";
import { deniedContent } from "@/features/permissions/deniedMessage";
import type { ClientError } from "@/types/actionResult";
import { readCsrfToken } from "@/utils/csrfCookie";
import { ALLOWED_CONTENT_TYPES } from "./contentTypes";
import { ATTACH_MAX_FILE_BYTES, FILE_ATTACHMENTS_STRINGS } from "./fileAttachments.constants";
import type { FileEntityType } from "./listFilesForEntity";
import { confirmUploadAction, requestUploadAction } from "./serverActions";

const ALLOWED_TYPES = new Set<string>(ALLOWED_CONTENT_TYPES);
function failureText(error: ClientError, fallback: string): string {
  return error.id === ERROR_IDS.PERM_DENIED ? deniedContent(error.denial).body : fallback;
}

const MAX_MB = Math.round(ATTACH_MAX_FILE_BYTES / 1024 / 1024);

export async function uploadOneFile(
  file: File,
  entityType: FileEntityType,
  entityId: string,
): Promise<string | null> {
  if (file.size > ATTACH_MAX_FILE_BYTES) {
    return FILE_ATTACHMENTS_STRINGS.tooLarge(file.name, MAX_MB);
  }
  if (!ALLOWED_TYPES.has(file.type)) {
    return FILE_ATTACHMENTS_STRINGS.unsupportedType(file.name);
  }

  try {
    const csrfToken = readCsrfToken();
    const requested = await requestUploadAction(csrfToken, {
      entityType,
      entityId,
      filename: file.name,
      contentType: file.type as (typeof ALLOWED_CONTENT_TYPES)[number],
      size: file.size,
    });
    if (!requested.ok) {
      return failureText(requested.error, FILE_ATTACHMENTS_STRINGS.uploadFailed(file.name));
    }
    const { fileId, post } = requested.value;

    const form = new FormData();
    for (const [k, v] of Object.entries(post.fields)) form.append(k, v);
    form.append("file", file);
    const uploaded = await fetch(post.url, { method: "POST", body: form });
    if (!uploaded.ok) return FILE_ATTACHMENTS_STRINGS.uploadFailed(file.name);

    const confirmed = await confirmUploadAction(csrfToken, fileId);
    if (!confirmed.ok) {
      return failureText(confirmed.error, FILE_ATTACHMENTS_STRINGS.uploadFailed(file.name));
    }
    return null;
  } catch {
    return FILE_ATTACHMENTS_STRINGS.uploadFailed(file.name);
  }
}
