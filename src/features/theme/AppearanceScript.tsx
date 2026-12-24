"use client";

import type { ReactNode } from "react";

export function AppearanceScript({ html, nonce }: { html: string; nonce?: string }): ReactNode {
  if (typeof window !== "undefined") return null;
  return (
    <script
      nonce={nonce}
      // biome-ignore lint/security/noDangerouslySetInnerHtml: fixed, non-user string; must be inline to beat first paint
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
