import type { ExtensionEnvShape } from "@/types/extensionEnv";

export const extensionEnvShape = {} satisfies ExtensionEnvShape;

export const extensionSecretFileVars =
  [] as const satisfies readonly (keyof typeof extensionEnvShape)[];
