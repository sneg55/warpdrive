"use client";

import type React from "react";
import { createContext, useContext } from "react";

const XDmsEnabledContext = createContext(false);

export function XDmsEnabledProvider({
  enabled,
  children,
}: {
  enabled: boolean;
  children: React.ReactNode;
}): React.ReactNode {
  return <XDmsEnabledContext.Provider value={enabled}>{children}</XDmsEnabledContext.Provider>;
}

export function useXDmsEnabled(): boolean {
  return useContext(XDmsEnabledContext);
}
