import type { z } from "zod";

export type ExtensionEnvShape = Readonly<Record<Uppercase<string>, z.ZodType>>;

export type WithoutReservedNames<Shape, ReservedName> = {
  [Name in keyof Shape]: Name extends ReservedName ? never : Shape[Name];
};
