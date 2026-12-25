import { db } from "@/db/client";
import { afterCancelled } from "@/features/scheduling/afterCommit";
import { cancelBooking } from "@/features/scheduling/manage";
import {
  answerPublic,
  methodNotAllowed,
  publicDeps,
  type TokenContext,
} from "@/features/scheduling/publicHttp";
import { ok } from "@/types/result";

export const runtime = "nodejs";

export function GET(): Response {
  return methodNotAllowed("POST");
}

export async function POST(request: Request, context: TokenContext): Promise<Response> {
  const about = { route: "manage/cancel", kind: "write", request, context } as const;
  return answerPublic(about, async (manageToken, signal) => {
    const cancelled = await cancelBooking(db, publicDeps(), manageToken, signal);
    if (!cancelled.ok) return cancelled;
    await afterCancelled(db, cancelled.value);
    return ok({});
  });
}
