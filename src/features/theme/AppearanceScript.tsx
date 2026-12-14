"use client";

import type { ReactNode } from "react";

export function AppearanceScript({ html }: { html: string }): ReactNode {
  if (typeof window !== "undefined") return null;
  return (
    <script
      // biome-ignore lint/security/noDangerouslySetInnerHtml: fixed, non-user string; must be inline to beat first paint
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
