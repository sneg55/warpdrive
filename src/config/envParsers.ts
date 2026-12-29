import { z } from "zod";
import { normalizeAllowedMailHost } from "@/lib/mailHost";

export const boolFromString = z.enum(["true", "false"]).transform((v) => v === "true");

export const optionalBoolFromString = z.preprocess(
  (v) => (v === "" ? undefined : v),
  boolFromString.optional(),
);

export const flagFromString = z.string().transform((v) => v === "true" || v === "1");

export const optionalUrl = z
  .union([z.literal(""), z.string().url()])
  .optional()
  .transform((v) => (v == null || v.length === 0 ? undefined : v));

export const WEB_URL = /^https?:\/\//;
export const allowedMailHosts = z
  .string()
  .default("")
  .transform((raw, ctx) => {
    const hosts: string[] = [];
    for (const entry of raw.split(",").filter((part) => part.trim() !== "")) {
      const host = normalizeAllowedMailHost(entry);
      if (host === null) {
        ctx.addIssue({
          code: "custom",
          message: `"${entry.trim()}" is not a host name, an IP address or a *.domain wildcard`,
        });
        return z.NEVER;
      }
      hosts.push(host);
    }
    return hosts;
  });

const TRAILING_SLASHES = /\/+$/;

export const oidcIssuerUrl = optionalUrl.transform((v) => v?.replace(TRAILING_SLASHES, ""));
