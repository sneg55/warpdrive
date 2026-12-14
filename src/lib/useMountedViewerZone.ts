"use client";
import { useIsClient } from "./useIsClient";
import { useViewerZone } from "./useViewerZone";

export function useMountedViewerZone(): string | null {
  const isClient = useIsClient();
  const zone = useViewerZone();
  return isClient ? zone : null;
}
