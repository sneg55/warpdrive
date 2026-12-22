import type { ResponseConfig, ZodContentObject } from "@asteasolutions/zod-to-openapi";
import type { z } from "zod";

export type ErrorResponses = Record<string, ResponseConfig>;

export function jsonContent(schema: z.ZodType, example?: unknown): ZodContentObject {
  if (example === undefined) return { "application/json": { schema } };
  return { "application/json": { schema, example } };
}
