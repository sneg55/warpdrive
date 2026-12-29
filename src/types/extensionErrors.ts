import type { TRPC_ERROR_CODE_KEY } from "@trpc/server";

export type ExtensionErrorIds = Readonly<Record<string, `E_EXT_${string}`>>;

export interface ExtensionErrorDetail {
  code: TRPC_ERROR_CODE_KEY;
  title: string;
  body: string;
}

export type ExtensionErrorDetails<Ids extends ExtensionErrorIds> = Readonly<
  Record<Ids[keyof Ids], ExtensionErrorDetail>
>;
