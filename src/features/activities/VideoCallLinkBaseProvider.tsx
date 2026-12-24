"use client";

import type React from "react";
import { createContext, useContext } from "react";

const VideoCallLinkBaseContext = createContext<string | null>(null);

export function VideoCallLinkBaseProvider({
  base,
  children,
}: {
  base: string | null;
  children: React.ReactNode;
}): React.ReactNode {
  return (
    <VideoCallLinkBaseContext.Provider value={base}>{children}</VideoCallLinkBaseContext.Provider>
  );
}

export function useVideoCallLinkBase(): string | null {
  return useContext(VideoCallLinkBaseContext);
}
