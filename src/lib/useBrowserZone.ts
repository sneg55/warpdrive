"use client";
import { browserTimeZone } from "./browserTimeZone";
import { resolveDisplayZone } from "./displayZone";
import { useIsClient } from "./useIsClient";

export function useBrowserZone(): string | null {
  const isClient = useIsClient();
  return isClient ? resolveDisplayZone(browserTimeZone()) : null;
}
