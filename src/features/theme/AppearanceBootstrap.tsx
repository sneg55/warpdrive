"use client";
import { useServerInsertedHTML } from "next/navigation";
import type React from "react";
export function AppearanceBootstrap({ script }: { script: string }): React.ReactNode {
  useServerInsertedHTML(() => (
    <script
      // biome-ignore lint/security/noDangerouslySetInnerHtml: fixed, non-user string; must be inline to beat first paint
      dangerouslySetInnerHTML={{ __html: script }}
    />
  ));
  return null;
}
