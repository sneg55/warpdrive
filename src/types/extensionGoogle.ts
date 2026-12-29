import type { NextRequest, NextResponse } from "next/server";
import type { AppContext } from "@/server/trpc/context";

export interface GoogleCallbackContext {
  db: AppContext["db"];
  session: NonNullable<AppContext["session"]>;
}

export interface GoogleCallback {
  statePrefix: string;
  handle: (
    req: NextRequest,
    ctx: GoogleCallbackContext,
    signal: AbortSignal,
  ) => Promise<NextResponse>;
}
