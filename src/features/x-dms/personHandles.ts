import { X_PROFILE_URL_PATTERN, X_RESERVED_PATHS } from "@/constants/xDms";

function handleFromValue(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const handle = X_PROFILE_URL_PATTERN.exec(value.trim())?.[1]?.toLowerCase();
  if (handle === undefined || X_RESERVED_PATHS.has(handle)) return null;
  return handle;
}

export function xHandlesFromCustomFields(customFields: unknown): string[] {
  if (typeof customFields !== "object" || customFields === null || Array.isArray(customFields))
    return [];
  const handles = Object.values(customFields).map(handleFromValue);
  return [...new Set(handles.filter((h): h is string => h !== null))];
}
