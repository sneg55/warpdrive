"use client";

import type React from "react";
import { createContext, useContext } from "react";

const SchedulerOnContext = createContext(true);

export function SchedulerOnProvider({
  on,
  children,
}: {
  on: boolean;
  children: React.ReactNode;
}): React.ReactNode {
  return <SchedulerOnContext.Provider value={on}>{children}</SchedulerOnContext.Provider>;
}

export function useSchedulerOn(): boolean {
  return useContext(SchedulerOnContext);
}
