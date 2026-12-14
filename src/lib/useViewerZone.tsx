"use client";
import { createContext, type ReactNode, useContext } from "react";
import { browserTimeZone } from "./browserTimeZone";
import { resolveTimeZone } from "./localDayRange";
import { useIsClient } from "./useIsClient";

const ViewerTimeZoneContext = createContext<string | null>(null);

export function ViewerTimeZoneProvider({
  value,
  children,
}: {
  value: string | null;
  children: ReactNode;
}): ReactNode {
  return <ViewerTimeZoneContext.Provider value={value}>{children}</ViewerTimeZoneContext.Provider>;
}

export function useViewerZone(): string | null {
  const stored = useContext(ViewerTimeZoneContext);
  const isClient = useIsClient();
  if (stored !== null && stored !== "") return resolveTimeZone(stored);
  return isClient ? resolveTimeZone(browserTimeZone()) : null;
}
