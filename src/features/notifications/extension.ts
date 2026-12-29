import { z } from "zod";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import { NOTIFICATION_TYPES, type NotificationType } from "@/constants/notificationTypes";
import { extensionNotificationKinds } from "@/extensions/shared/notificationKinds";
import { err, ok, type Result } from "@/types/result";

const DECLARED_KINDS: readonly string[] = extensionNotificationKinds;
const PLACEHOLDER_ORIGIN = "https://warpdrive.invalid";

const ROOT_RELATIVE = /^\/(?![/\\])/;
const STRIPPED_BY_URL_PARSER = /[\t\n\r]/;

function canonicalInAppPath(href: string): string | null {
  if (!ROOT_RELATIVE.test(href) || STRIPPED_BY_URL_PARSER.test(href)) return null;
  if (!URL.canParse(href, PLACEHOLDER_ORIGIN)) return null;
  const { origin, pathname, search, hash } = new URL(href, PLACEHOLDER_ORIGIN);
  if (origin !== PLACEHOLDER_ORIGIN || pathname.startsWith("//")) return null;
  return `${pathname}${search}${hash}`;
}

const inAppPathSchema = z.string().transform((href, ctx) => {
  const path = canonicalInAppPath(href);
  if (path !== null) return path;
  ctx.addIssue({ code: "custom", message: "must be a path inside the app" });
  return z.NEVER;
});

const extensionPayloadSchema = z.object({
  kind: z.string().min(1),
  title: z.string().regex(/\S/),
  href: inAppPathSchema,
});

export type ExtensionNotificationKind = (typeof extensionNotificationKinds)[number];

type StoredExtensionPayload = z.infer<typeof extensionPayloadSchema>;

export type ExtensionNotificationPayload = StoredExtensionPayload & {
  kind: ExtensionNotificationKind;
};

export function checkExtensionPayload(payload: unknown): Result<StoredExtensionPayload, AppError> {
  const parsed = extensionPayloadSchema.safeParse(payload);
  if (parsed.success && DECLARED_KINDS.includes(parsed.data.kind)) return ok(parsed.data);
  return err(
    new AppError(
      ERROR_IDS.NOTIF_EXTENSION_PAYLOAD_INVALID,
      "an extension notification needs a declared kind, a title and an in-app path",
    ),
  );
}

export function extensionText(payload: unknown): string | null {
  const parsed = extensionPayloadSchema.safeParse(payload);
  return parsed.success ? parsed.data.title : null;
}

export function extensionHref(payload: unknown): string | null {
  const parsed = extensionPayloadSchema.safeParse(payload);
  return parsed.success ? parsed.data.href : null;
}

export function preferenceTypes(): readonly NotificationType[] {
  if (DECLARED_KINDS.length > 0) return NOTIFICATION_TYPES;
  return NOTIFICATION_TYPES.filter((type) => type !== "extension");
}
