import type { ExtensionErrorDetails } from "@/types/extensionErrors";
import type { extensionErrorIds } from "./errorIds";

export const extensionErrorDetails = {} as const satisfies ExtensionErrorDetails<
  typeof extensionErrorIds
>;
